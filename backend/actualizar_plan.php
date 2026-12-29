<?php
ob_start();
ini_set('display_errors', 0);
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/conexion.php';

if (!isset($_SESSION['user_id']) || !isset($_SESSION['id_negocio'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'No autorizado. Inicia sesión.']);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
    exit;
}

// Verificar que el usuario sea administrador del negocio (no un profesional del equipo)
$stmtRol = $pdo->prepare("SELECT rol_en_local FROM personal_negocio WHERE id_negocio = ? AND id_usuario = ? LIMIT 1");
$stmtRol->execute([$_SESSION['id_negocio'], $_SESSION['user_id']]);
if ($stmtRol->fetchColumn() !== 'admin') {
    http_response_code(403);
    if (ob_get_length()) ob_clean();
    echo json_encode(['success' => false, 'error' => 'Solo el administrador del negocio puede modificar el plan.']);
    exit;
}

$contentType = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
if (strpos($contentType, 'application/json') !== false) {
    $inputData = json_decode(file_get_contents('php://input'), true);
} else {
    $inputData = $_POST;
}

$id_negocio = $_SESSION['id_negocio'];
$id_usuario = $_SESSION['user_id'];
$targetPlan = isset($inputData['plan']) ? trim($inputData['plan']) : '';

$validPlans = ['Basico', 'Profesional', 'Premium'];
$planNormalizado = '';
foreach ($validPlans as $vp) {
    if (strcasecmp($vp, $targetPlan) === 0 || 
        ($vp === 'Basico' && (strcasecmp($targetPlan, 'simple') === 0 || strcasecmp($targetPlan, 'básico') === 0)) ||
        ($vp === 'Profesional' && (strcasecmp($targetPlan, 'intermedio') === 0)) ||
        ($vp === 'Premium' && (strcasecmp($targetPlan, 'completo') === 0))) {
        $planNormalizado = $vp;
        break;
    }
}

if (empty($planNormalizado)) {
    echo json_encode(['success' => false, 'error' => 'Plan no válido especificado.']);
    exit;
}

try {
    // Obtener datos actuales del negocio
    $stmtN = $pdo->prepare("SELECT nombre_fantasia, plan, estado_pago, fecha_alta, max_profesionales, descuento_aplicado_pct FROM negocios WHERE id = ?");
    $stmtN->execute([$id_negocio]);
    $business = $stmtN->fetch(PDO::FETCH_ASSOC);

    if (!$business) {
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => false, 'error' => 'Negocio no encontrado.']);
        exit;
    }

    $estadoPago = strtolower(trim($business['estado_pago'] ?? 'prueba'));
    $planActual = $business['plan'] ?? 'Basico';

    $getRank = function($p) {
        $pLower = strtolower($p ?? '');
        if (strpos($pLower, 'premium') !== false || strpos($pLower, 'completo') !== false) return 3;
        if (strpos($pLower, 'profesional') !== false || strpos($pLower, 'intermedio') !== false) return 2;
        return 1;
    };

    $currentRank = $getRank($planActual);
    $targetRank = $getRank($planNormalizado);

    $isDowngrade = ($targetRank < $currentRank);
    $isUpgrade = ($targetRank > $currentRank);
    $isSame = ($targetRank === $currentRank);

    $nombrePlanDisplay = ($planNormalizado === 'Basico') ? 'Simple' : $planNormalizado;
    $nombrePlanAnterior = ($planActual === 'Basico') ? 'Simple' : $planActual;

    if ($isSame) {
        echo json_encode(['success' => false, 'error' => "Tu negocio ya se encuentra en el Plan {$nombrePlanDisplay}."]);
        exit;
    }

    // En cuentas activas/pagadas, los upgrades requieren abonar la diferencia prorrateada
    if ($estadoPago !== 'prueba' && $isUpgrade) {
        echo json_encode([
            'success' => false, 
            'error' => 'Para subir a un plan superior en cuentas activas se requiere abonar la diferencia prorrateada.'
        ]);
        exit;
    }

    // Calcular nuevo precio pactado para el negocio
    // Plan Premium: precio base fijo ($35.000) con profesionales ilimitados + hasta 100 alumnos totales (+$700 c/extra)
    $nuevoPrecioPactado = 8889.0;
    try {
        $stmtCfg = $pdo->query("SELECT precio_basico, precio_intermedio, precio_premium, descuento_porcentaje, descuento_hasta, COALESCE(alumnos_incluidos_premium, 100) AS alumnos_incluidos_premium, COALESCE(precio_alumno_extra_premium, 1000) AS precio_alumno_extra_premium, COALESCE(prem_desc_100_200, 20) AS prem_desc_100_200, COALESCE(prem_desc_300_400, 30) AS prem_desc_300_400, COALESCE(prem_desc_400_500, 40) AS prem_desc_400_500, COALESCE(prem_desc_500_600, 50) AS prem_desc_500_600 FROM configuracion_global ORDER BY id ASC LIMIT 1");
        $cfgPrecios = $stmtCfg ? $stmtCfg->fetch(PDO::FETCH_ASSOC) : null;
        if ($planNormalizado === 'Premium') {
            $rawPrem = ($cfgPrecios && !empty($cfgPrecios['precio_premium']) && round((float)$cfgPrecios['precio_premium']) != 16667)
                ? (float)$cfgPrecios['precio_premium']
                : 35000.0;
            $discPremBase = isset($cfgPrecios['descuento_porcentaje']) ? (int)$cfgPrecios['descuento_porcentaje'] : 10;
            if (!empty($cfgPrecios['descuento_hasta']) && strtotime($cfgPrecios['descuento_hasta']) < time()) {
                $discPremBase = 0;
            }
            if (!empty($business['descuento_aplicado_pct']) && (int)$business['descuento_aplicado_pct'] > 0) {
                $discPremBase = max($discPremBase, (int)$business['descuento_aplicado_pct']);
            }
            $basePrem = round($rawPrem * (100 - $discPremBase) / 100);
            $inclAlu = ($cfgPrecios && !empty($cfgPrecios['alumnos_incluidos_premium'])) ? (int)$cfgPrecios['alumnos_incluidos_premium'] : 100;
            $unitExtra = ($cfgPrecios && isset($cfgPrecios['precio_alumno_extra_premium'])) ? (float)$cfgPrecios['precio_alumno_extra_premium'] : 1000.0;
            $alumnosTotales = 0;
            try {
                $stmtAlu = $pdo->prepare("SELECT COUNT(*) FROM clientes_negocio WHERE id_negocio = ?");
                $stmtAlu->execute([$id_negocio]);
                $alumnosTotales = (int)$stmtAlu->fetchColumn();
            } catch (Exception $eAlu) {}
            $alumnosExtra = max(0, $alumnosTotales - $inclAlu);
            $discExtra = 0;
            if ($alumnosExtra > 0) {
                if ($alumnosTotales >= 500) $discExtra = (int)($cfgPrecios['prem_desc_500_600'] ?? 50);
                elseif ($alumnosTotales >= 400) $discExtra = (int)($cfgPrecios['prem_desc_400_500'] ?? 40);
                elseif ($alumnosTotales >= 300) $discExtra = (int)($cfgPrecios['prem_desc_300_400'] ?? 30);
                else $discExtra = (int)($cfgPrecios['prem_desc_100_200'] ?? 20);
                $discExtra = min(50, max(0, $discExtra));
            }
            $unitFinal = round($unitExtra * (100 - $discExtra) / 100);
            $nuevoPrecioPactado = round($basePrem + ($alumnosExtra * $unitFinal));
        } elseif ($cfgPrecios) {
            $rawBase = ($planNormalizado === 'Profesional') ? (float)($cfgPrecios['precio_intermedio'] ?? 11111) : (float)($cfgPrecios['precio_basico'] ?? 8889);

            $discPct = isset($cfgPrecios['descuento_porcentaje']) ? (int)$cfgPrecios['descuento_porcentaje'] : 10;
            if (!empty($cfgPrecios['descuento_hasta']) && strtotime($cfgPrecios['descuento_hasta']) < time()) {
                $discPct = 0;
            }
            if (!empty($business['descuento_aplicado_pct']) && (int)$business['descuento_aplicado_pct'] > 0) {
                $discPct = max($discPct, (int)$business['descuento_aplicado_pct']);
            }

            $precioUno = round($rawBase * (100 - $discPct) / 100);
            if ($currentRank === 3 || (int)($business['max_profesionales'] ?? 1) > 5) {
                $stmtTeamCnt = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio WHERE id_negocio = ?");
                $stmtTeamCnt->execute([$id_negocio]);
                $newMaxProfs = max(1, min(5, (int)$stmtTeamCnt->fetchColumn()));
            } else {
                $newMaxProfs = max(1, min(5, (int)($business['max_profesionales'] ?? 1)));
            }
            $profCount = $newMaxProfs;
            if ($profCount === 1) {
                $nuevoPrecioPactado = $precioUno;
            } else {
                $volDisc = min(50, $profCount * 5); // 5% por profesional
                $nuevoPrecioPactado = round(($precioUno * $profCount) * (1 - $volDisc / 100));
            }
        }
    } catch (Exception $ePactado) {}

    if (!isset($newMaxProfs)) {
        if ($currentRank === 3 || (int)($business['max_profesionales'] ?? 1) > 5) {
            $stmtTeamCnt = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio WHERE id_negocio = ?");
            $stmtTeamCnt->execute([$id_negocio]);
            $newMaxProfs = max(1, min(5, (int)$stmtTeamCnt->fetchColumn()));
        } else {
            $newMaxProfs = max(1, min(5, (int)($business['max_profesionales'] ?? 1)));
        }
    }

    $_updPlanMigFlag = sys_get_temp_dir() . '/agendatina_mig_actplan_' . (int)@filemtime(__FILE__) . '.flag';
    if (!file_exists($_updPlanMigFlag)) {
        try { $pdo->query("SELECT precio_pactado FROM negocios LIMIT 1"); }
        catch(Exception $eCol) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN precio_pactado DECIMAL(10,2) DEFAULT NULL"); } catch(Exception $eCol2) {} }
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
        } catch(Throwable $eTbl) {}
        @file_put_contents($_updPlanMigFlag, '1');
    }

    if ($planNormalizado === 'Premium') {
        $stmtUp = $pdo->prepare("UPDATE negocios SET plan = ?, precio_pactado = ?, max_profesionales = 999 WHERE id = ?");
        $stmtUp->execute([$planNormalizado, $nuevoPrecioPactado, $id_negocio]);
    } else {
        $stmtUp = $pdo->prepare("UPDATE negocios SET plan = ?, precio_pactado = ?, max_profesionales = ? WHERE id = ?");
        $stmtUp->execute([$planNormalizado, $nuevoPrecioPactado, $newMaxProfs, $id_negocio]);
    }

    // Actualizar también la sesión del usuario activo
    $_SESSION['plan'] = $planNormalizado;

    // Preparar descripción detallada del cambio
    $nombreNegocio = $business['nombre_fantasia'] ?? 'Negocio ID #' . $id_negocio;
    $motivoAlerta = $isDowngrade ? 'Planes / Downgrade a Plan ' . $nombrePlanDisplay : 'Planes / Cambio de Plan en Prueba';
    $descAlerta = $isDowngrade 
        ? "El negocio '{$nombreNegocio}' cambió a un plan más bajo: '{$nombrePlanDisplay}' (antes: '{$nombrePlanAnterior}'). Nuevo precio pactado: $" . number_format($nuevoPrecioPactado, 0, ',', '.') . "/mes."
        : "El negocio '{$nombreNegocio}' actualizó su plan a '{$nombrePlanDisplay}' durante su período de prueba. Precio pactado futuro: $" . number_format($nuevoPrecioPactado, 0, ',', '.') . "/mes.";

    // Registrar en historial_cambios_negocio
    try {
        $stmtHist = $pdo->prepare("INSERT INTO historial_cambios_negocio (id_negocio, tipo_evento, valor_anterior, valor_nuevo, detalle, origen, fecha) VALUES (?, 'cambio_plan', ?, ?, ?, 'cliente', NOW())");
        $stmtHist->execute([$id_negocio, $nombrePlanAnterior, $nombrePlanDisplay, $descAlerta]);
    } catch(Throwable $eHist) {}

    // Notificar al SuperAdmin
    try {
        require_once __DIR__ . '/helpers/notificar_admin_helper.php';
        notificarSuperAdminAlert(
            $pdo, 
            $motivoAlerta, 
            $descAlerta, 
            $id_negocio
        );
    } catch (Exception $eNotif) {}

    $msgSuccess = $isDowngrade 
        ? "¡Plan actualizado exitosamente al Plan {$nombrePlanDisplay}! El nuevo valor mensual regirá para tu próximo ciclo de facturación."
        : "¡Plan actualizado exitosamente al Plan {$nombrePlanDisplay}!";

    if (ob_get_length()) ob_clean();
    echo json_encode([
        'success' => true, 
        'message' => $msgSuccess,
        'plan' => $planNormalizado,
        'is_downgrade' => $isDowngrade
    ]);
} catch (Throwable $e) {
    error_log("Error en actualizar_plan.php: " . $e->getMessage());
    http_response_code(500);
    if (ob_get_length()) ob_clean();
    echo json_encode(['success' => false, 'error' => 'No pudimos actualizar tu plan en este momento. Intentá nuevamente.']);
}
?>