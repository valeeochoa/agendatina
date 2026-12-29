<?php
use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as PHPMailerException;
use PHPMailer\PHPMailer\SMTP;

if (!class_exists('PHPMailer\PHPMailer\PHPMailer')) {
    if (file_exists(__DIR__ . '/phpmailer/Exception.php')) @require_once __DIR__ . '/phpmailer/Exception.php';
    if (file_exists(__DIR__ . '/phpmailer/PHPMailer.php')) @require_once __DIR__ . '/phpmailer/PHPMailer.php';
    if (file_exists(__DIR__ . '/phpmailer/SMTP.php')) @require_once __DIR__ . '/phpmailer/SMTP.php';
}

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

header('Content-Type: application/json; charset=utf-8');

try {

// Permitir solo método POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
    exit;
}

// Recibir datos del formulario
$sena_action = isset($_POST['sena_action']) ? trim($_POST['sena_action']) : '';
$hold_id = isset($_POST['hold_id']) ? (int)$_POST['hold_id'] : 0;
$hold_token = isset($_POST['hold_token']) ? trim($_POST['hold_token']) : '';

// Cancelación inmediata de una reserva temporal de seña si el cliente salió sin ver los datos de transferencia
if ($sena_action === 'cancel_hold') {
    require_once __DIR__ . '/conexion.php';
    if ($hold_id > 0 && $hold_token !== '') {
        try {
            $stmtCancelHold = $pdo->prepare("
                UPDATE turnos 
                SET estado = 'cancelado', sena_hold_expires_at = NULL 
                WHERE id = :id 
                  AND sena_hold_token = :tok 
                  AND estado = 'pendiente' 
                  AND sena_hold_expires_at IS NOT NULL
            ");
            $stmtCancelHold->execute(['id' => $hold_id, 'tok' => $hold_token]);
        } catch (\Throwable $eCH) {}
    }
    echo json_encode(['success' => true, 'cancelled' => true]);
    exit;
}

$nombre = isset($_POST['nombre']) ? trim($_POST['nombre']) : '';
$apellido = isset($_POST['apellido']) ? trim($_POST['apellido']) : '';
$celular = isset($_POST['celular']) ? trim($_POST['celular']) : '';
$fecha = isset($_POST['fecha']) ? trim($_POST['fecha']) : '';
$hora = isset($_POST['hora']) ? trim($_POST['hora']) : '';
$servicio = isset($_POST['servicio']) ? trim($_POST['servicio']) : '';
$profesional = isset($_POST['profesional']) ? trim($_POST['profesional']) : 'Cualquiera (Sin preferencia)';
$metodo_pago = isset($_POST['metodo_pago']) ? trim($_POST['metodo_pago']) : '';
$ruta = isset($_POST['negocio']) ? trim($_POST['negocio']) : '';
$cupon_descuento = isset($_POST['cupon_descuento']) ? strtoupper(trim($_POST['cupon_descuento'])) : '';

// Validar datos básicos
if (empty($nombre) || empty($apellido) || empty($celular) || empty($fecha) || empty($hora) || empty($servicio)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Por favor, completa todos los campos requeridos.']);
    exit;
}

require_once __DIR__ . '/conexion.php';

try { $pdo->query("SELECT ultimo_pago FROM negocios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN ultimo_pago DATETIME DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT estado_pago FROM negocios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN estado_pago VARCHAR(50) DEFAULT 'prueba'"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT metodo_pago FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN metodo_pago VARCHAR(100) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT sena_hold_token FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN sena_hold_token VARCHAR(64) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT sena_hold_expires_at FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN sena_hold_expires_at DATETIME DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT fecha_alta FROM negocios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_alta DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(\Throwable $ex) {} }

// Auto-migraciones para tabla servicios
try { $pdo->query("SELECT cupo_maximo FROM servicios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN cupo_maximo INT DEFAULT 1"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT capacidad FROM servicios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN capacidad INT DEFAULT 1"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT email_profesional FROM servicios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN email_profesional VARCHAR(255) DEFAULT ''"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT duracion_minutos FROM servicios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN duracion_minutos INT DEFAULT 30"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT horarios_especificos_json FROM servicios LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN horarios_especificos_json LONGTEXT DEFAULT NULL"); } catch(\Throwable $ex) {} }

// Auto-migración tabla dias_bloqueados
try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS dias_bloqueados (
        id INT AUTO_INCREMENT PRIMARY KEY,
        id_negocio INT NOT NULL,
        fecha DATE NOT NULL,
        profesional VARCHAR(255) DEFAULT '',
        motivo VARCHAR(255) DEFAULT NULL,
        INDEX (id_negocio),
        INDEX (fecha)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch (\Throwable $eTblBloq) {}

// --- OBTENER DATOS DEL NEGOCIO DESDE LA BASE DE DATOS ---
$subVal = $ruta;
$idVal = (is_numeric($ruta) && (int)$ruta > 0) ? (int)$ruta : 0;
$stmtNegocio = $pdo->prepare("
    SELECT n.id, n.nombre_fantasia, n.estado_pago, n.ultimo_pago, n.fecha_alta, n.plan, u.email 
    FROM negocios n 
    LEFT JOIN personal_negocio pn ON n.id = pn.id_negocio AND pn.rol_en_local = 'admin'
    LEFT JOIN usuarios u ON pn.id_usuario = u.id
    WHERE n.ruta = :sub OR n.subdominio = :sub OR (n.id = :id AND :id > 0) LIMIT 1");
$stmtNegocio->execute(['sub' => $subVal, 'id' => $idVal]);
$negocioBD = $stmtNegocio->fetch();

if (!$negocioBD && !empty($subVal)) {
    try {
        $stmtCfg = $pdo->prepare("SELECT id_negocio FROM configuracion_web WHERE url_logo LIKE :s LIMIT 1");
        $stmtCfg->execute(['s' => "%$subVal%"]);
        $idFromCfg = $stmtCfg->fetchColumn();
        if ($idFromCfg) {
            $stmtNegocio->execute(['sub' => '', 'id' => (int)$idFromCfg]);
            $negocioBD = $stmtNegocio->fetch();
        }
    } catch (\Throwable $eCfg) {}
}

if (!$negocioBD) {
    http_response_code(404);
    echo json_encode(['success' => false, 'error' => 'Negocio no válido o URL incorrecta.']);
    exit;
}

$dbStatus = $negocioBD['estado_pago'] ?? 'prueba';
$isSuspended = ($dbStatus === 'suspendido');

if ($isSuspended) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Este negocio tiene las reservas temporalmente suspendidas por falta de pago.']);
    exit;
}

$fecha_display = $fecha;
if (!empty($fecha)) {
    $dateObj = DateTime::createFromFormat('Y-m-d', $fecha);
    if ($dateObj) {
        $fecha_display = $dateObj->format('d/m/Y');
    }
}

$id_negocio = $negocioBD['id'];
$businessName = $negocioBD['nombre_fantasia'];
$emailDestino = !empty($negocioBD['email']) ? $negocioBD['email'] : 'info@agendatina.site'; // Fallback por si está vacío

$isOwnerAdmin = false;
if (isset($_SESSION['id_negocio']) && (int)$_SESSION['id_negocio'] === (int)$id_negocio) {
    $isOwnerAdmin = true;
}
$isPastTurno = (strtotime("$fecha $hora:00") < time());
$estadoInicial = ($isOwnerAdmin && $isPastTurno) ? 'confirmado' : 'pendiente';

// (Opcional) A futuro aquí cargarás logo y colores desde tu tabla 'configuracion' 
// con $id_negocio en lugar del archivo web_data.json
$webDataFile = __DIR__ . '/web_data.json';
$webData = file_exists($webDataFile) ? json_decode(file_get_contents($webDataFile), true) : [];
$primaryColor = !empty($webData['color_primario']) ? $webData['color_primario'] : '#D11149';
$logo = !empty($webData['logo']) ? $webData['logo'] : '';

// Configuración del email
$to = $emailDestino;
$subject = "Nueva Solicitud de Turno - $fecha_display | $businessName";

$logoHtml = '';
if (!empty($logo)) {
    $logoHtml = "<img src='$logo' alt='$businessName' style='max-height: 70px; margin-bottom: 10px; border-radius: 8px;'>";
}

$numeroWhatsApp = preg_replace('/\D/', '', $celular); // Limpiar número para el enlace
$textoWhatsApp = "Hola " . ($nombre . " " . $apellido) . ", te escribo desde " . $businessName . " por tu solicitud de turno para el " . $fecha_display . " a las " . $hora . " hs (" . $servicio . ")" . (!empty($metodo_pago) ? " a abonar con " . $metodo_pago : "") . ".";
$urlWhatsApp = "https://wa.me/" . $numeroWhatsApp . "?text=" . urlencode($textoWhatsApp);


$message = "
<html>
<body style='font-family: Arial, sans-serif; color: #333; background-color: #f8fafc; padding: 20px;'>
    <div style='background-color: #fff; max-width: 600px; margin: 0 auto; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);'>
        
        <div style='background-color: #ffffff; padding: 30px 20px; text-align: center; border-bottom: 4px solid $primaryColor;'>
            $logoHtml
            <h1 style='color: $primaryColor; margin: 0; font-size: 26px; font-weight: 800;'>$businessName</h1>
        </div>
        
        <div style='padding: 30px;'>
            <h2 style='color: #1e293b; margin-top: 0;'>¡Nueva Solicitud de Turno!</h2>
            <p style='font-size: 16px; color: #475569;'>Has recibido una nueva solicitud de reserva desde tu página web.</p>
            
            <div style='background-color: #f1f5f9; padding: 20px; border-radius: 8px; border-left: 4px solid $primaryColor; margin: 25px 0;'>
                <p style='margin: 0 0 15px 0; font-size: 18px; color: #0f172a;'><strong>Detalles de la reserva:</strong></p>
                <table style='width: 100%; border-collapse: collapse;'>
                    <tr><td style='padding: 6px 0; color: #64748b;'><strong>Nombre:</strong></td><td style='padding: 6px 0; font-weight: bold;'>$nombre $apellido</td></tr>
                    <tr><td style='padding: 6px 0; color: #64748b;'><strong>Celular:</strong></td><td style='padding: 6px 0; font-weight: bold;'>$celular</td></tr>
                    <tr><td style='padding: 6px 0; color: #64748b;'><strong>Servicio:</strong></td><td style='padding: 6px 0; font-weight: bold;'>$servicio</td></tr>
                    <tr><td style='padding: 6px 0; color: #64748b;'><strong>Profesional:</strong></td><td style='padding: 6px 0; font-weight: bold;'>$profesional</td></tr>
                    <tr><td style='padding: 6px 0; color: #64748b;'><strong>Fecha y Hora:</strong></td><td style='padding: 6px 0; font-weight: bold; color: $primaryColor;'>$fecha_display a las $hora hs</td></tr>
                    " . (!empty($metodo_pago) ? "<tr><td style='padding: 6px 0; color: #64748b;'><strong>Pago:</strong></td><td style='padding: 6px 0; font-weight: bold;'>$metodo_pago</td></tr>" : "") . "
                </table>
            </div>
            
            <p style='margin-top: 20px; color: #475569;'>Por favor, comunícate al número proporcionado para confirmar el horario con el cliente y evitar confusiones.</p>
            
            <div style='text-align: center; margin-top: 35px;'>
                <a href='$urlWhatsApp' style='background-color: #25D366; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;'>Contactar por WhatsApp</a>
            </div>
        </div>
        
        <div style='background-color: #f8fafc; padding: 15px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8;'>
            Este es un mensaje automático generado por <strong>Agendatina</strong>.
        </div>
    </div>
</body>
</html>
";

// --- GUARDAR EN BASE DE DATOS PARA LA AGENDA VIRTUAL (auto-migraciones una sola vez por versión) ---
$_enviarMigFlag = sys_get_temp_dir() . '/agendatina_mig_enviar_' . (int)@filemtime(__FILE__) . '.flag';
if (!file_exists($_enviarMigFlag)) {
try { $pdo->query("SELECT profesional FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN profesional VARCHAR(255) DEFAULT 'Cualquiera (Sin preferencia)'"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT id_servicio FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN id_servicio INT DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT cliente_nombre FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN cliente_nombre VARCHAR(255) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT cliente_celular FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN cliente_celular VARCHAR(255) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT nombre FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN nombre VARCHAR(255) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT apellido FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN apellido VARCHAR(255) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT celular FROM turnos LIMIT 1"); } 
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN celular VARCHAR(255) DEFAULT NULL"); } catch(\Throwable $ex) {} }

try { $pdo->query("SELECT cupon_usado FROM turnos LIMIT 1"); }
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN cupon_usado VARCHAR(50) DEFAULT NULL"); } catch(\Throwable $e2) {} }

try { $pdo->query("SELECT descuento_pct FROM turnos LIMIT 1"); }
catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE turnos ADD COLUMN descuento_pct INT DEFAULT 0"); } catch(\Throwable $e2) {} }

// Asegurar compatibilidad de tipos nullables en tabla turnos
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN id_servicio INT NULL DEFAULT NULL"); } catch(\Throwable $ex) {}
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN nombre VARCHAR(255) NULL DEFAULT NULL"); } catch(\Throwable $ex) {}
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN apellido VARCHAR(255) NULL DEFAULT NULL"); } catch(\Throwable $ex) {}
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN celular VARCHAR(255) NULL DEFAULT NULL"); } catch(\Throwable $ex) {}
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN cliente_nombre VARCHAR(255) NULL DEFAULT NULL"); } catch(\Throwable $ex) {}
try { $pdo->exec("ALTER TABLE turnos MODIFY COLUMN cliente_celular VARCHAR(255) NULL DEFAULT NULL"); } catch(\Throwable $ex) {}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS cupones_descuento (
        id INT AUTO_INCREMENT PRIMARY KEY,
        id_negocio INT NOT NULL,
        codigo VARCHAR(50) NOT NULL,
        cliente_celular VARCHAR(50) DEFAULT NULL,
        cliente_nombre VARCHAR(255) DEFAULT NULL,
        porcentaje_descuento INT DEFAULT 10,
        usado TINYINT(1) DEFAULT 0,
        fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP,
        fecha_expiracion DATETIME NOT NULL,
        fecha_uso DATETIME DEFAULT NULL,
        INDEX (id_negocio),
        INDEX (codigo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch (\Throwable $eTbl) {}

$colsCupones = [
    'porcentaje_descuento' => 'INT DEFAULT 10',
    'nombre' => 'VARCHAR(150) DEFAULT NULL',
    'cliente_celular' => 'VARCHAR(50) DEFAULT NULL',
    'cliente_nombre' => 'VARCHAR(255) DEFAULT NULL',
    'usado' => 'TINYINT(1) DEFAULT 0',
    'usos_maximos' => 'INT DEFAULT 1',
    'usos_actuales' => 'INT DEFAULT 0',
    'activo' => 'TINYINT(1) DEFAULT 1',
    'es_acumulable' => 'TINYINT(1) DEFAULT 0',
    'profesional_asignado' => 'VARCHAR(255) DEFAULT NULL',
    'id_servicio' => 'INT DEFAULT NULL',
    'id_usuario_creador' => 'INT DEFAULT NULL',
    'fecha_creacion' => 'DATETIME DEFAULT CURRENT_TIMESTAMP',
    'fecha_expiracion' => 'DATETIME DEFAULT NULL',
    'fecha_uso' => 'DATETIME DEFAULT NULL'
];
foreach ($colsCupones as $cName => $cDef) {
    try { $pdo->query("SELECT $cName FROM cupones_descuento LIMIT 1"); } 
    catch(\Throwable $e) { try { $pdo->exec("ALTER TABLE cupones_descuento ADD COLUMN $cName $cDef"); } catch(\Throwable $ex) {} }
}

foreach ([
    'reserva_sena_1h' => 'TINYINT(1) DEFAULT 0',
    'whatsapp_comprobante' => 'VARCHAR(50) DEFAULT NULL',
    'datos_transferencia' => 'TEXT DEFAULT NULL',
    'porcentaje_sena' => 'INT DEFAULT 50',
    'usar_cupones_descuento' => 'TINYINT(1) DEFAULT 0',
    'cupon_descuento_pct' => 'INT DEFAULT 10',
    'cupon_duracion_horas' => 'INT DEFAULT 24',
    'whatsapp_contacto' => 'VARCHAR(50) DEFAULT NULL',
    'tiempo_entre_turnos' => 'INT DEFAULT 0',
    'turnos_simultaneos' => "VARCHAR(10) DEFAULT 'no'",
    'horarios_detallados_json' => 'TEXT DEFAULT NULL',
    'dias_trabajo' => "VARCHAR(50) DEFAULT '1,2,3,4,5,6'",
    'hora_apertura' => "VARCHAR(10) DEFAULT '09:00'",
    'hora_cierre' => "VARCHAR(10) DEFAULT '19:00'",
    'hora_descanso_inicio' => "VARCHAR(10) DEFAULT NULL",
    'hora_descanso_fin' => "VARCHAR(10) DEFAULT NULL"
] as $colCw => $defCw) {
    try { $pdo->query("SELECT $colCw FROM configuracion_web LIMIT 1"); }
    catch(\Throwable $eCw) { try { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN $colCw $defCw"); } catch(\Throwable $eCw2) {} }
}

/*
 * TODO (Futuro - Comentado temporalmente por indicación del usuario):
 * Lógica de expiración automática de reservas pendientes de seña tras 1 hora sin comprobante
 * sin necesidad de cron externo:
 * $pdo->prepare("UPDATE turnos SET estado = 'cancelado' WHERE id_negocio = ? AND estado = 'pendiente' AND creado_en < DATE_SUB(NOW(), INTERVAL 1 HOUR)")->execute([$id_negocio]);
 */

foreach ([
    'datos_transferencia' => 'TEXT DEFAULT NULL',
    'metodos_pago' => 'VARCHAR(255) DEFAULT NULL',
    'porcentaje_sena' => 'INT DEFAULT NULL',
    'reserva_sena_1h' => 'TINYINT(1) DEFAULT NULL',
    'whatsapp_comprobante' => 'VARCHAR(60) DEFAULT NULL'
] as $colPn => $defPn) {
    try { $pdo->query("SELECT $colPn FROM personal_negocio LIMIT 1"); }
    catch(\Throwable $ePn) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN $colPn $defPn"); } catch(\Throwable $ePn2) {} }
}
@file_put_contents($_enviarMigFlag, '1');
}

$cuponAplicadoCodigo = null;
$descuentoAplicadoPct = 0;
$precio_servicio = 0;
$monto_sena = 0;

try {
    $pdo->beginTransaction();

    $cliente_nombre = $nombre . ' ' . $apellido;

    // Buscar el ID del servicio en base al nombre para insertarlo como Clave Foránea
    $idServNum = (is_numeric($servicio) && (int)$servicio > 0) ? (int)$servicio : 0;
    $profCleanMatch = (!empty($profesional) && $profesional !== 'Cualquiera (Sin preferencia)' && $profesional !== 'Cualquiera') ? trim($profesional) : '';
    $stmtServ = $pdo->prepare("SELECT id, precio, duracion_minutos, email_profesional, capacidad, COALESCE(cupo_maximo, capacidad, 1) AS cupo_maximo, horarios_especificos_json FROM servicios WHERE id_negocio = :id_negocio AND (LOWER(TRIM(nombre_servicio)) = LOWER(TRIM(:servicio)) OR (id = :id_serv_num AND :id_serv_num_chk > 0)) ORDER BY (CASE WHEN :prof_match != '' AND LOWER(TRIM(COALESCE(profesional, ''))) = LOWER(TRIM(:prof_match2)) THEN 1 ELSE 0 END) DESC, (CASE WHEN horarios_especificos_json IS NOT NULL AND horarios_especificos_json != '' THEN 1 ELSE 0 END) DESC LIMIT 1");
    $stmtServ->execute([
        'id_negocio' => $id_negocio,
        'servicio' => trim((string)$servicio),
        'id_serv_num' => $idServNum,
        'id_serv_num_chk' => $idServNum,
        'prof_match' => $profCleanMatch,
        'prof_match2' => $profCleanMatch
    ]);
    $serv = $stmtServ->fetch();
    $id_servicio = $serv ? $serv['id'] : null;
    $duracion_nuevo = $serv && !empty($serv['duracion_minutos']) ? (int)$serv['duracion_minutos'] : 30;
    $capacidad_nuevo = $serv && !empty($serv['cupo_maximo']) ? (int)$serv['cupo_maximo'] : ($serv && !empty($serv['capacidad']) ? (int)$serv['capacidad'] : 1);
    $email_profesional = $serv && !empty($serv['email_profesional']) ? $serv['email_profesional'] : null;
    $precio_servicio = $serv && !empty($serv['precio']) ? (float)$serv['precio'] : 0;

    // =========================================================================
    // VALIDACIÓN DE DÍAS BLOQUEADOS Y HORARIO DE ATENCIÓN
    // =========================================================================
    if (!($isOwnerAdmin && $isPastTurno)) {
        $stmtBloq = $pdo->prepare("SELECT id FROM dias_bloqueados WHERE id_negocio = :id AND fecha = :fecha AND (profesional = '' OR profesional = :profesional OR :profesional = 'Cualquiera (Sin preferencia)') LIMIT 1");
        $stmtBloq->execute(['id' => $id_negocio, 'fecha' => $fecha, 'profesional' => $profesional]);
        if ($stmtBloq->fetch()) {
            $pdo->rollBack();
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'La fecha seleccionada se encuentra bloqueada para reservas.']);
            exit;
        }
    }

    $stmtConfig = $pdo->prepare("SELECT turnos_simultaneos, tipo_calendario, tiempo_entre_turnos, anticipacion_turno_min, dias_trabajo, hora_apertura, hora_cierre, hora_descanso_inicio, hora_descanso_fin, horarios_detallados_json, reserva_sena_1h, whatsapp_comprobante, datos_transferencia, porcentaje_sena, usar_cupones_descuento, cupon_descuento_pct, cupon_duracion_horas, whatsapp_contacto, notificaciones_email, email_notif_inmediata FROM configuracion_web WHERE id_negocio = :id LIMIT 1");
    $stmtConfig->execute(['id' => $id_negocio]);
    $configWeb = $stmtConfig->fetch(PDO::FETCH_ASSOC);
    if (!is_array($configWeb)) $configWeb = [];

    // Si el turno se reserva con un profesional específico, consultar si tiene horarios o formas de pago propias en personal_negocio
    if (!empty($profesional) && $profesional !== 'Cualquiera (Sin preferencia)' && $profesional !== 'Cualquiera') {
        try {
            $stmtProfPn = $pdo->prepare("SELECT pn.dias_trabajo, pn.hora_apertura, pn.hora_cierre, pn.hora_descanso_inicio, pn.hora_descanso_fin, pn.horarios_detallados_json, pn.datos_transferencia, pn.metodos_pago, pn.porcentaje_sena, pn.reserva_sena_1h, pn.whatsapp_comprobante 
                                         FROM personal_negocio pn 
                                         JOIN usuarios u ON u.id = pn.id_usuario 
                                         WHERE pn.id_negocio = :id AND (LOWER(TRIM(u.nombre_completo)) = LOWER(TRIM(:p)) OR pn.id_usuario = :p_uid) 
                                         LIMIT 1");
            $stmtProfPn->execute([
                'id' => $id_negocio,
                'p' => $profesional,
                'p_uid' => is_numeric($profesional) ? (int)$profesional : 0
            ]);
            $profSched = $stmtProfPn->fetch(PDO::FETCH_ASSOC);
            if ($profSched) {
                if (!empty($profSched['hora_apertura'])) $configWeb['hora_apertura'] = $profSched['hora_apertura'];
                if (!empty($profSched['hora_cierre'])) $configWeb['hora_cierre'] = $profSched['hora_cierre'];
                if (isset($profSched['hora_descanso_inicio']) && $profSched['hora_descanso_inicio'] !== '') $configWeb['hora_descanso_inicio'] = $profSched['hora_descanso_inicio'];
                if (isset($profSched['hora_descanso_fin']) && $profSched['hora_descanso_fin'] !== '') $configWeb['hora_descanso_fin'] = $profSched['hora_descanso_fin'];
                if (!empty($profSched['dias_trabajo'])) $configWeb['dias_trabajo'] = $profSched['dias_trabajo'];
                if (!empty($profSched['horarios_detallados_json']) && $profSched['horarios_detallados_json'] !== '{}') {
                    $configWeb['horarios_detallados_json'] = $profSched['horarios_detallados_json'];
                }
                if (!empty(trim($profSched['datos_transferencia'] ?? ''))) {
                    $configWeb['datos_transferencia'] = trim($profSched['datos_transferencia']);
                }
                if (!empty(trim($profSched['metodos_pago'] ?? ''))) {
                    $configWeb['metodos_pago'] = trim($profSched['metodos_pago']);
                }
                if (isset($profSched['porcentaje_sena']) && $profSched['porcentaje_sena'] !== null) {
                    $configWeb['porcentaje_sena'] = (int)$profSched['porcentaje_sena'];
                }
                if (isset($profSched['reserva_sena_1h']) && $profSched['reserva_sena_1h'] !== null) {
                    $configWeb['reserva_sena_1h'] = (int)$profSched['reserva_sena_1h'];
                }
                if (!empty(trim($profSched['whatsapp_comprobante'] ?? ''))) {
                    $configWeb['whatsapp_comprobante'] = trim($profSched['whatsapp_comprobante']);
                }
            }
        } catch (Exception $eProfSched) {}
    }

    if ($configWeb && !($isOwnerAdmin && $isPastTurno)) {
        $minAdvTurno = max(0, (int)($configWeb['anticipacion_turno_min'] ?? 0));
        $horaShort5 = substr(trim($hora), 0, 5);
        $turnoStartTs = strtotime("$fecha $horaShort5:00");
        $turnoEndMinTs = strtotime("$fecha $horaShort5:59");
        if ($turnoStartTs !== false) {
            if ($minAdvTurno > 0) {
                if ($turnoStartTs < (time() + ($minAdvTurno * 60))) {
                    $pdo->rollBack();
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => 'El horario seleccionado no cumple con la anticipación mínima configurada por el establecimiento.']);
                    exit;
                }
            } elseif ($turnoEndMinTs !== false && time() > $turnoEndMinTs) {
                $pdo->rollBack();
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'El horario seleccionado ya transcurrió. Por favor elige otro horario disponible.']);
                exit;
            }
        }
        $dayOfWeek = (int)date('w', strtotime($fecha)); // 0 = Domingo, 1 = Lunes...
        $servHDet = ($serv && !empty($serv['horarios_especificos_json'])) ? json_decode($serv['horarios_especificos_json'], true) : null;
        $hasServSchedule = (is_array($servHDet) && count($servHDet) > 0);
        $hDet = $hasServSchedule ? $servHDet : (!empty($configWeb['horarios_detallados_json']) ? json_decode($configWeb['horarios_detallados_json'], true) : null);
        $dayData = null;
        if (is_array($hDet)) {
            $numKey = (string)$dayOfWeek;
            $dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
            if (isset($hDet[$numKey])) $dayData = $hDet[$numKey];
            elseif (isset($dayNames[$dayOfWeek]) && isset($hDet[$dayNames[$dayOfWeek]])) $dayData = $hDet[$dayNames[$dayOfWeek]];
        }

        if ($hasServSchedule && (!is_array($dayData) || empty($dayData['activo']) || empty($dayData['tramos']) || !is_array($dayData['tramos']))) {
            $pdo->rollBack();
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'El servicio seleccionado no tiene horarios habilitados en el día elegido.']);
            exit;
        }

        if (is_array($dayData)) {
            if (isset($dayData['activo']) && ($dayData['activo'] === false || $dayData['activo'] === 0 || $dayData['activo'] === '0')) {
                $pdo->rollBack();
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => $hasServSchedule ? 'El servicio seleccionado no tiene horarios habilitados en el día elegido.' : 'El establecimiento no realiza atenciones en el día seleccionado.']);
                exit;
            }
            if (!empty($dayData['tramos']) && is_array($dayData['tramos'])) {
                $tHora = strtotime("$fecha $horaShort5:00");
                $tFin = $tHora + ($duracion_nuevo * 60);
                $fitsInTramo = false;
                foreach ($dayData['tramos'] as $tramo) {
                    $trIni5 = substr(trim((string)($tramo['inicio'] ?? '09:00')), 0, 5);
                    $trFin5 = substr(trim((string)($tramo['fin'] ?? '18:00')), 0, 5);
                    $trStart = strtotime("$fecha $trIni5:00");
                    $trEnd = strtotime("$fecha $trFin5:00");
                    if ($tHora !== false && $trStart !== false && $trEnd !== false && $tHora >= $trStart && $tFin <= $trEnd) {
                        $fitsInTramo = true;
                        break;
                    }
                }
                if (!$fitsInTramo) {
                    $pdo->rollBack();
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => $hasServSchedule ? 'El horario seleccionado no corresponde a los horarios habilitados para este servicio.' : 'El horario seleccionado no coincide con los turnos de atención del establecimiento.']);
                    exit;
                }
            }
        } else {
            // Validar día de la semana laborable tradicional
            $diasTrabajoStr = isset($configWeb['dias_trabajo']) ? $configWeb['dias_trabajo'] : '1,2,3,4,5,6';
            if (!empty($diasTrabajoStr)) {
                $diasArray = array_map('intval', explode(',', $diasTrabajoStr));
                if (!in_array($dayOfWeek, $diasArray)) {
                    $pdo->rollBack();
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => 'El establecimiento no realiza atenciones en el día de la semana seleccionado.']);
                    exit;
                }
            }

            // Validar horario de descanso tradicional
            $hDescInicio = !empty($configWeb['hora_descanso_inicio']) ? $configWeb['hora_descanso_inicio'] : '';
            $hDescFin = !empty($configWeb['hora_descanso_fin']) ? $configWeb['hora_descanso_fin'] : '';
            if ($hDescInicio && $hDescFin) {
                $tHora = strtotime("$fecha $hora:00");
                $tDescInicio = strtotime("$fecha $hDescInicio:00");
                $tDescFin = strtotime("$fecha $hDescFin:00");
                if ($tHora >= $tDescInicio && $tHora < $tDescFin) {
                    $pdo->rollBack();
                    http_response_code(400);
                    echo json_encode(['success' => false, 'error' => 'El horario seleccionado coincide con el tiempo de descanso del establecimiento.']);
                    exit;
                }
            }
        }
    }

    // =========================================================================
    // SISTEMA ANTICOLISIONES (Evitar Doble Reserva Simultánea)
    // =========================================================================
    // Primero auto-cancelar cualquier reserva temporal de seña abandonada ya expirada
    try {
        $pdo->prepare("UPDATE turnos SET estado = 'cancelado', sena_hold_expires_at = NULL WHERE id_negocio = :id_neg AND estado = 'pendiente' AND sena_hold_expires_at IS NOT NULL AND sena_hold_expires_at < NOW()")
            ->execute(['id_neg' => $id_negocio]);
    } catch (\Throwable $eCleanHold) {}

    $simultaneos = $configWeb ? ($configWeb['turnos_simultaneos'] ?? 'no') : 'no';
    $isConfirmingExistingHold = ($sena_action === 'confirm_hold' && $hold_id > 0 && $hold_token !== '');
    $isCreatingHold = ($sena_action === 'hold');
    $generatedHoldToken = $isCreatingHold ? bin2hex(random_bytes(16)) : null;

    if ($isConfirmingExistingHold) {
        // Confirmar la reserva temporal que ya bloqueó este mismo cliente al entrar al panel de seña
        $stmtVerifyHold = $pdo->prepare("SELECT id FROM turnos WHERE id = :id AND id_negocio = :id_neg AND sena_hold_token = :tok AND estado = 'pendiente' LIMIT 1 FOR UPDATE");
        $stmtVerifyHold->execute(['id' => $hold_id, 'id_neg' => $id_negocio, 'tok' => $hold_token]);
        if (!$stmtVerifyHold->fetch()) {
            $pdo->rollBack();
            http_response_code(409);
            echo json_encode(['success' => false, 'error' => 'Tu reserva temporal venció o fue cancelada. Por favor, volvé a seleccionar un horario disponible.']);
            exit;
        }
        $pdo->prepare("UPDATE turnos SET sena_hold_expires_at = NULL, created_at = NOW() WHERE id = :id AND id_negocio = :id_neg")
            ->execute(['id' => $hold_id, 'id_neg' => $id_negocio]);
        $lastTurnoId = $hold_id;
    } else {
    if (!($isOwnerAdmin && $isPastTurno) && $simultaneos !== 'si') {
        // Bloqueo de fila para lectura concurrente de los turnos de ese día
        $stmtCheck = $pdo->prepare("
            SELECT t.hora, s.duracion_minutos, t.id_servicio 
            FROM turnos t 
            LEFT JOIN servicios s ON t.id_servicio = s.id 
            WHERE t.id_negocio = :id_negocio 
            AND t.fecha = :fecha 
            AND (t.profesional = :profesional OR t.profesional = 'Cualquiera (Sin preferencia)' OR :profesional = 'Cualquiera (Sin preferencia)')
            AND t.estado IN ('pendiente', 'confirmado', 'bloqueado')
            FOR UPDATE
        ");
        $stmtCheck->execute([
            'id_negocio' => $id_negocio,
            'fecha' => $fecha,
            'profesional' => $profesional
        ]);
        $turnosExistentes = $stmtCheck->fetchAll(PDO::FETCH_ASSOC);

        $nuevoInicio = strtotime("$fecha $hora:00");
        $nuevoFin = $nuevoInicio + ($duracion_nuevo * 60);
        $bufferSec = max(0, (int)($configWeb['tiempo_entre_turnos'] ?? 0)) * 60;

        $choque = false;
        $cuposOcupados = 0;

        foreach ($turnosExistentes as $te) {
            $duracion_existente = !empty($te['duracion_minutos']) ? (int)$te['duracion_minutos'] : 30;
            $tInicio = strtotime("$fecha {$te['hora']}:00");
            $tFin = $tInicio + ($duracion_existente * 60);

            // Superposición: Si el nuevo turno inicia antes de que termine el otro, y termina después de que el otro inicie
            if ($nuevoInicio < ($tFin + $bufferSec) && ($nuevoFin + $bufferSec) > $tInicio) {
                if ($te['id_servicio'] == $id_servicio && $tInicio == $nuevoInicio && $capacidad_nuevo > 1) {
                    $cuposOcupados++;
                } else {
                    $choque = true;
                    break;
                }
            }
        }

        if ($choque || $cuposOcupados >= $capacidad_nuevo) {
            $pdo->rollBack();
            http_response_code(409);
            if ($cuposOcupados >= $capacidad_nuevo && $capacidad_nuevo > 1) {
                echo json_encode(['success' => false, 'error' => 'Los cupos para esta clase o servicio en este horario ya están completamente llenos.']);
            } else {
                echo json_encode(['success' => false, 'error' => 'El horario seleccionado acaba de ser reservado por otra persona o se superpone con un turno existente. Por favor, actualiza la página y elige un nuevo horario.']);
            }
            exit;
        }
    }

    $stmt = $pdo->prepare(
        "INSERT INTO turnos (id_negocio, nombre, apellido, celular, cliente_nombre, cliente_celular, fecha, hora, servicio, profesional, id_servicio, metodo_pago, estado, sena_hold_token, sena_hold_expires_at) 
         VALUES (:id_negocio, :nombre, :apellido, :celular, :cliente_nombre, :cliente_celular, :fecha, :hora, :servicio, :profesional, :id_servicio, :metodo_pago, :estado, :hold_tok, " . ($isCreatingHold ? "DATE_ADD(NOW(), INTERVAL 10 MINUTE)" : "NULL") . ")"
    );

    $stmt->execute([
        'id_negocio' => $id_negocio,
        'nombre' => $nombre,
        'apellido' => $apellido,
        'celular' => $celular,
        'cliente_nombre' => $cliente_nombre,
        'cliente_celular' => $celular,
        'fecha' => $fecha,
        'hora' => $hora,
        'servicio' => $servicio,
        'profesional' => $profesional,
        'id_servicio' => $id_servicio,
        'metodo_pago' => $metodo_pago,
        'estado' => $estadoInicial,
        'hold_tok' => $generatedHoldToken,
    ]);

    $lastTurnoId = (int)$pdo->lastInsertId();
    }

    // Si solo estamos reteniendo el turno mientras el cliente ve el aviso previo de seña, confirmar transacción y responder sin enviar mails todavía
    if ($isCreatingHold) {
        $pdo->commit();
        echo json_encode([
            'success' => true,
            'is_hold' => true,
            'hold_id' => $lastTurnoId,
            'hold_token' => $generatedHoldToken,
            'turno_id' => $lastTurnoId
        ]);
        exit;
    }

    if (!empty($cupon_descuento) && !empty($configWeb['usar_cupones_descuento'])) {
        $stmtCup = $pdo->prepare("SELECT id, codigo, porcentaje_descuento, usos_maximos, usos_actuales, profesional_asignado, id_servicio 
                                  FROM cupones_descuento 
                                  WHERE id_negocio = :id_neg 
                                    AND UPPER(codigo) = :cod 
                                    AND (activo IS NULL OR activo = 1)
                                    AND (usos_maximos IS NULL OR usos_maximos <= 0 OR usado = 0 OR usos_actuales < usos_maximos) 
                                    AND (fecha_expiracion IS NULL OR fecha_expiracion >= NOW()) 
                                  LIMIT 1 FOR UPDATE");
        $stmtCup->execute(['id_neg' => $id_negocio, 'cod' => $cupon_descuento]);
        $rowCup = $stmtCup->fetch(PDO::FETCH_ASSOC);
        if (!$rowCup) {
            $pdo->rollBack();
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => "El cupón de descuento ingresado no es válido, ha alcanzado el límite de usos, se encuentra inactivo o ha superado su fecha máxima de vigencia."]);
            exit;
        }

        // Validar si el cupón está restringido a un profesional específico
        if (!empty($rowCup['profesional_asignado']) && trim($rowCup['profesional_asignado']) !== '') {
            $profReq = trim($rowCup['profesional_asignado']);
            if (empty($profesional) || strcasecmp(trim($profesional), $profReq) !== 0) {
                $pdo->rollBack();
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => "El cupón ingresado solo es válido para turnos atendidos por " . htmlspecialchars($profReq) . "."]);
                exit;
            }
        }

        // Validar si el cupón está restringido a un servicio específico
        if (!empty($rowCup['id_servicio']) && (int)$rowCup['id_servicio'] > 0) {
            $svcReqId = (int)$rowCup['id_servicio'];
            if (empty($id_servicio) || (int)$id_servicio !== $svcReqId) {
                $pdo->rollBack();
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => "El cupón ingresado es exclusivo para otro servicio del negocio."]);
                exit;
            }
        }

        $cuponAplicadoCodigo = $rowCup['codigo'];
        $descuentoAplicadoPct = (int)($rowCup['porcentaje_descuento'] ?? ($configWeb['cupon_descuento_pct'] ?? 10));
        
        $newUsos = (int)($rowCup['usos_actuales'] ?? 0) + 1;
        $maxUsos = (int)($rowCup['usos_maximos'] ?? 0);
        $isUsadoNow = ($maxUsos > 0 && $newUsos >= $maxUsos) ? 1 : 0;
        $pdo->prepare("UPDATE cupones_descuento SET usos_actuales = ?, usado = ?, fecha_uso = NOW() WHERE id = ?")->execute([$newUsos, $isUsadoNow, $rowCup['id']]);
        
        if ($lastTurnoId) {
            try {
                $pdo->prepare("UPDATE turnos SET cupon_usado = ?, descuento_pct = ? WHERE id = ?")->execute([$cuponAplicadoCodigo, $descuentoAplicadoPct, $lastTurnoId]);
            } catch (Exception $eUpCup) {}
        }
    }

    if ($descuentoAplicadoPct > 0 && $precio_servicio > 0) {
        $precio_servicio = round($precio_servicio * (1 - ($descuentoAplicadoPct / 100)), 2);
    }
    $pctSena = !empty($configWeb['porcentaje_sena']) ? (int)$configWeb['porcentaje_sena'] : 50;
    if ($precio_servicio > 0 && $pctSena > 0) {
        $monto_sena = round($precio_servicio * ($pctSena / 100), 2);
    }

    $isReservaSena1h = !empty($configWeb['reserva_sena_1h']);
    if ($isReservaSena1h) {
        $subject = "⏳ Turno en Espera de Confirmación (Reserva 1h - Seña) - $fecha_display | $businessName";
    }

    $pdo->commit();

} catch (\Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Error al procesar reserva de turno: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Error al guardar el turno en la base de datos. ' . $e->getMessage()]);
    exit;
}

// URL directa hacia la agenda o calendario según el plan del negocio
$protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (isset($_SERVER['SERVER_PORT']) && $_SERVER['SERVER_PORT'] == 443) ? 'https' : 'http';
$host = $_SERVER['HTTP_HOST'] ?? 'localhost';
$scriptDir = rtrim(dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/\\');
$basePath = ($scriptDir === '/' || $scriptDir === '\\') ? '' : $scriptDir;

$planNegocioRaw = mb_strtolower(trim($negocioBD['plan'] ?? 'basico'), 'UTF-8');
$isProOrPremium = (
    strpos($planNegocioRaw, 'profesional') !== false ||
    strpos($planNegocioRaw, 'intermedio') !== false ||
    strpos($planNegocioRaw, 'premium') !== false ||
    strpos($planNegocioRaw, 'completo') !== false
);
$tipoCal = strtolower(trim($configWeb['tipo_calendario'] ?? 'mensual'));
$calFile = ($tipoCal === 'semanal') ? 'calendarioSemanal.html' : 'calendarioMensual.html';

if ($isProOrPremium) {
    $turnoFocusUrl = "{$protocol}://{$host}{$basePath}/agenda.html?tab=pendientes&focus=" . urlencode((string)$lastTurnoId) . "&fecha=" . urlencode($fecha);
    $ctaText = "Ver y Confirmar Turno en Agenda →";
} else {
    $turnoFocusUrl = "{$protocol}://{$host}{$basePath}/{$calFile}?date=" . urlencode($fecha) . "&focus=" . urlencode((string)$lastTurnoId);
    $ctaText = "Ver y Confirmar Turno en Calendario →";
}
$agendaFocusUrl = $turnoFocusUrl;

// Los datos de transferencia / pagos del profesional (con fallback al negocio) ya fueron resueltos en $configWeb arriba
$datosTransferenciaResuelto = $configWeb['datos_transferencia'] ?? '';

// Responder al cliente de forma instantánea para que el modal de comprobante abra en < 1 segundo
$responseJson = json_encode([
    'success' => true,
    'mail_enviado' => true,
    'turno_id' => $lastTurnoId,
    'reserva_sena_1h' => (int)($configWeb['reserva_sena_1h'] ?? 0),
    'datos_transferencia' => $datosTransferenciaResuelto,
    'whatsapp_comprobante' => !empty($configWeb['whatsapp_comprobante']) ? $configWeb['whatsapp_comprobante'] : ($configWeb['whatsapp_contacto'] ?? ''),
    'cupon_descuento_pct' => (int)($configWeb['cupon_descuento_pct'] ?? 10),
    'cupon_duracion_horas' => (int)($configWeb['cupon_duracion_horas'] ?? 24),
    'porcentaje_sena' => (int)($configWeb['porcentaje_sena'] ?? 50),
    'precio_servicio' => $precio_servicio,
    'monto_sena' => $monto_sena,
    'cupon_aplicado' => $cuponAplicadoCodigo,
    'descuento_pct' => $descuentoAplicadoPct,
    'business_name' => $businessName,
    'fecha_display' => $fecha_display,
    'hora' => $hora,
    'servicio' => $servicio,
    'cliente_nombre' => $nombre . ' ' . $apellido
]);

ignore_user_abort(true);
if (ob_get_level() > 0) {
    @ob_end_clean();
}
header('Content-Type: application/json; charset=utf-8');
header('Connection: close');
header('Content-Length: ' . strlen($responseJson));
echo $responseJson;
@flush();
if (function_exists('fastcgi_finish_request')) {
    fastcgi_finish_request();
}

// Si es un turno previo/pasado ingresado por el negocio, omitir envío de emails y WhatsApp
if ($isPastTurno) {
    exit;
}

$mailEnviado = false;
$notifEmailActive = !isset($configWeb['notificaciones_email']) || (int)$configWeb['notificaciones_email'] === 1;
$notifInmediataActive = !isset($configWeb['email_notif_inmediata']) || (int)$configWeb['email_notif_inmediata'] === 1;

try {
    if ($notifEmailActive && $notifInmediataActive && class_exists('PHPMailer\\PHPMailer\\PHPMailer')) {
        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Host       = 'localhost';
        $mail->SMTPAuth   = true;
        $mail->Username   = 'no-reply@agendatina.site';
        $mail->Password   = 'Tlqb*Er0kQ';
        $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Port       = 587;
        $mail->CharSet    = 'UTF-8';
        $mail->Timeout    = 3;
        $mail->SMTPOptions = array('ssl' => array('verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true));

        // Mail al dueño
        $mail->setFrom('no-reply@agendatina.site', 'Agendatina (Turnos)');
        $mail->addAddress($to);
        $mail->isHTML(true);

        if ($isReservaSena1h) {
            $bannerSena = "
            <div style='background-color: #fffbeb; border: 2px solid #f59e0b; padding: 18px; border-radius: 10px; margin-bottom: 22px; text-align: left;'>
                <p style='margin: 0 0 8px 0; color: #b45309; font-size: 16px; font-weight: 800;'>⏱️ Reserva automática por 1 hora en espera de confirmación</p>
                <p style='margin: 0; color: #78350f; font-size: 14px; line-height: 1.5;'>
                    El turno ha sido reservado provisoriamente. El cliente está por transferir la seña acordada (" . (!empty($monto_sena) ? "<strong>\$monto_sena</strong> ($pctSena%)" : "$pctSena%") . ") y enviarte el comprobante por WhatsApp. 
                    Recuerda verificar el pago antes de confirmar definitivamente el turno en tu agenda.
                </p>
                <div style='margin-top: 14px;'>
                    <a href='{$turnoFocusUrl}' target='_blank' style='display: inline-block; background-color: #d11149; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 18px; border-radius: 8px;'>
                        {$ctaText}
                    </a>
                </div>
            </div>";
            $message = str_replace("<h2 style='color: #1e293b; margin-top: 0;'>¡Nueva Solicitud de Turno!</h2>", $bannerSena . "<h2 style='color: #1e293b; margin-top: 0;'>¡Turno en Espera de Confirmación (Seña)!</h2>", $message);
        } else {
            $ctaBtnNormal = "
            <div style='text-align: center; margin-top: 16px;'>
                <a href='{$turnoFocusUrl}' target='_blank' style='display: inline-block; background-color: #334155; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 13px; padding: 10px 20px; border-radius: 8px;'>
                    {$ctaText}
                </a>
            </div>";
            $message = str_replace("</a>\n            </div>\n        </div>", "</a>\n            </div>{$ctaBtnNormal}\n        </div>", $message);
        }

        $mail->Subject = $subject;
        $mail->Body = $message;
        @$mail->send();
        $mailEnviado = true;

        // Mail al profesional (si tiene email configurado)
        if (!empty($email_profesional)) {
            $mail->clearAddresses();
            $mail->addAddress($email_profesional);
            $profSubject = "Nuevo Turno Asignado - $fecha_display | $businessName";
            $profMessage = str_replace(
                "Has recibido una nueva solicitud de reserva desde tu página web.", 
                "Hola <strong>$profesional</strong>, se te ha asignado un nuevo turno en la agenda de $businessName.", 
                $message
            );
            $profMessage = str_replace("¡Nueva Solicitud de Turno!", "¡Nuevo Turno Asignado!", $profMessage);
            $mail->Subject = $profSubject;
            $mail->Body = $profMessage;
            @$mail->send();
        }
    }
} catch (\Throwable $eMail) {
    // Falló correo, pero el turno ya está en la DB
    error_log("Error al enviar correo de notificación: " . $eMail->getMessage());
}

// Envío automático de notificación por WhatsApp vía Meta Cloud API (si está configurada y activa)
try {
    require_once __DIR__ . '/helpers/whatsapp_meta_helper.php';
    $stmtWpp = $pdo->prepare("SELECT whatsapp_contacto FROM configuracion_web WHERE id_negocio = ?");
    $stmtWpp->execute([$id_negocio]);
    $wppContact = $stmtWpp->fetchColumn();
    
    if (!empty($wppContact)) {
        enviarNotificacionWhatsAppMeta($pdo, $id_negocio, $wppContact, $cliente_nombre, $fecha_display, $hora, $servicio, $profesional);
    }
} catch (\Throwable $eWpp) {
    error_log("Error en notificación WhatsApp Meta: " . $eWpp->getMessage());
}



} catch (\Throwable $fatalErr) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        try { $pdo->rollBack(); } catch (\Throwable $eRb) {}
    }
    error_log("Error crítico en enviar_turno: " . $fatalErr->getMessage() . " en " . $fatalErr->getFile() . ":" . $fatalErr->getLine());
    http_response_code(200);
    echo json_encode([
        'success' => false,
        'error' => 'No se pudo completar la reserva del turno: ' . $fatalErr->getMessage()
    ]);
    exit;
}
?>