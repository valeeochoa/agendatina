<?php
require_once __DIR__ . '/conexion.php';

header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['user_id']) || !isset($_SESSION['id_negocio'])) {
    echo json_encode(['success' => false, 'error' => 'No autorizado.']);
    exit;
}

if (isset($_SESSION['rol_en_local']) && $_SESSION['rol_en_local'] === 'profesional') {
    echo json_encode(['success' => false, 'error' => 'Solo el administrador o dueño del negocio puede subir comprobantes de pago.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !isset($_FILES['comprobante'])) {
    echo json_encode(['success' => false, 'error' => 'No se recibió ningún archivo.']);
    exit;
}

$id_negocio = $_SESSION['id_negocio'];

// Instanciar FileUploader para comprobantes (Límite 5MB, admite imágenes y PDF)
$uploader = new FileUploader('comprobantes');
$res = $uploader->upload($_FILES['comprobante'], 5 * 1024 * 1024, ['jpg', 'jpeg', 'png', 'webp', 'pdf'], ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], false);

if (!$res['success']) {
    echo json_encode(['success' => false, 'error' => $res['error']]);
    exit;
}

$urlComprobante = $res['url'];
$planTarget = isset($_POST['plan']) ? trim($_POST['plan']) : null;
$montoPost = isset($_POST['monto']) ? (float)$_POST['monto'] : null;

try {
    // Asegurar que las columnas 'comprobante' y 'fecha_subida_comprobante' existan en la tabla negocios
    try { $pdo->query("SELECT comprobante FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN comprobante VARCHAR(255) DEFAULT NULL"); }

    try { $pdo->query("SELECT fecha_subida_comprobante FROM negocios LIMIT 1"); }
    catch(Exception $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_subida_comprobante DATETIME DEFAULT NULL"); } catch(Exception $e2) {} }

    // Si se especificó un nuevo plan, actualizarlo también en el negocio y la sesión
    if (!empty($planTarget)) {
        $stmtOldP = $pdo->prepare("SELECT plan FROM negocios WHERE id = ?");
        $stmtOldP->execute([$id_negocio]);
        $oldPlanDb = $stmtOldP->fetchColumn() ?: 'Básico';

        $pdo->prepare("UPDATE negocios SET estado_pago = 'pendiente_revision', comprobante = ?, fecha_subida_comprobante = NOW(), plan = ? WHERE id = ?")
            ->execute([$urlComprobante, $planTarget, $id_negocio]);
        $_SESSION['plan'] = $planTarget;

        try {
            $pdo->exec("CREATE TABLE IF NOT EXISTS `historial_cambios_negocio` (
                `id` INT AUTO_INCREMENT PRIMARY KEY,
                `id_negocio` INT NOT NULL,
                `tipo_evento` VARCHAR(50) NOT NULL,
                `valor_anterior` VARCHAR(100) DEFAULT NULL,
                `valor_nuevo` VARCHAR(100) DEFAULT NULL,
                `detalle` TEXT DEFAULT NULL,
                `origen` VARCHAR(50) DEFAULT 'cliente',
                `fecha` DATETIME DEFAULT CURRENT_TIMESTAMP,
                KEY `idx_negocio_fecha` (`id_negocio`, `fecha`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $stmtHist = $pdo->prepare("INSERT INTO historial_cambios_negocio (id_negocio, tipo_evento, valor_anterior, valor_nuevo, detalle, origen, fecha) VALUES (?, 'cambio_plan', ?, ?, 'Comprobante de pago para upgrade subido por el cliente', 'cliente', NOW())");
            $stmtHist->execute([$id_negocio, $oldPlanDb, $planTarget]);
        } catch(Throwable $eH) {}
    } else {
        $pdo->prepare("UPDATE negocios SET estado_pago = 'pendiente_revision', comprobante = ?, fecha_subida_comprobante = NOW() WHERE id = ?")
            ->execute([$urlComprobante, $id_negocio]);
    }

    // Insertar también en la tabla comprobantes_pago para reflejar en el panel admin
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `comprobantes_pago` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `id_negocio` INT NOT NULL,
            `monto` DECIMAL(10,2) DEFAULT NULL,
            `plan` VARCHAR(50) DEFAULT NULL,
            `archivo_path` VARCHAR(255) NOT NULL,
            `nombre_archivo` VARCHAR(255) DEFAULT NULL,
            `fecha_pago` DATETIME DEFAULT CURRENT_TIMESTAMP,
            `estado` VARCHAR(50) DEFAULT 'pendiente',
            `notas` TEXT DEFAULT NULL
        )");
        $origName = $_FILES['comprobante']['name'] ?? 'comprobante';
        $planParaComp = $planTarget;
        $montoParaComp = $montoPost;
        try {
            $stmtBizInfo = $pdo->prepare("SELECT plan, precio_pactado FROM negocios WHERE id = ? LIMIT 1");
            $stmtBizInfo->execute([$id_negocio]);
            $bizInfo = $stmtBizInfo->fetch(PDO::FETCH_ASSOC);
            if ($bizInfo) {
                if (empty($planParaComp)) $planParaComp = !empty($_POST['plan_actual']) ? trim($_POST['plan_actual']) : ($bizInfo['plan'] ?? 'Básico');
                if ($montoParaComp === null || $montoParaComp <= 0) $montoParaComp = !empty($bizInfo['precio_pactado']) ? (float)$bizInfo['precio_pactado'] : 0;
            }
        } catch (Throwable $eBI) {}
        $notasTxt = !empty($planTarget) ? "Comprobante de upgrade enviado por cliente (Plan: {$planTarget})" : "Comprobante enviado por cliente (Plan: {$planParaComp})";
        $stmtIns = $pdo->prepare("INSERT INTO comprobantes_pago (id_negocio, monto, plan, archivo_path, nombre_archivo, fecha_pago, estado, notas) VALUES (?, ?, ?, ?, ?, NOW(), 'pendiente', ?)");
        $stmtIns->execute([$id_negocio, $montoParaComp, $planParaComp, $urlComprobante, $origName, $notasTxt]);
    } catch(Exception $exComp) {}

    require_once __DIR__ . '/helpers/notificar_admin_helper.php';
    $msgAdmin = !empty($planTarget) ? "El cliente subió un nuevo comprobante de pago para upgrade a Plan {$planTarget} (Archivo: {$origName})." : "El cliente subió un nuevo comprobante de pago para su revisión (Archivo: {$origName}).";
    notificarSuperAdminAlert($pdo, 'Pagos / Comprobante de Pago', $msgAdmin, $id_negocio);

    echo json_encode(['success' => true]);
} catch(Exception $e) {
    @unlink($res['absolute_path']); // Borrar el archivo si falla la base de datos
    error_log("Error al procesar comprobante: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'No se pudo registrar el comprobante de pago. Por favor intenta nuevamente.']);
}
?>