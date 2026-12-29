<?php
header('Content-Type: application/json; charset=utf-8');
ini_set('display_errors', 0);

require_once __DIR__ . '/conexion.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
    exit;
}

if (!isset($_SESSION['user_id']) || empty($_SESSION['id_negocio'])) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'No autorizado. Iniciá sesión para continuar.']);
    exit;
}

$id_usuario = (int)$_SESSION['user_id'];
$id_negocio = (int)$_SESSION['id_negocio'];

// Verificar rol administrador en el negocio activo
$stmtRol = $pdo->prepare("SELECT rol_en_local FROM personal_negocio WHERE id_negocio = ? AND id_usuario = ? LIMIT 1");
$stmtRol->execute([$id_negocio, $id_usuario]);
$rol = $stmtRol->fetchColumn();
if ($rol !== 'admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Solo el administrador del negocio puede completar el cuestionario inicial.']);
    exit;
}

// Auto-migraciones transparentes (una sola vez por versión)
$_cuestMigFlag = sys_get_temp_dir() . '/agendatina_mig_cuest_' . (int)@filemtime(__FILE__) . '.flag';
if (!file_exists($_cuestMigFlag)) {
$migrations = [
    ["SELECT rubro FROM negocios LIMIT 1", "ALTER TABLE negocios ADD COLUMN rubro VARCHAR(100) DEFAULT NULL"],
    ["SELECT cuestionario_completado FROM negocios LIMIT 1", "ALTER TABLE negocios ADD COLUMN cuestionario_completado TINYINT(1) DEFAULT 0"],
    ["SELECT cuestionario_json FROM negocios LIMIT 1", "ALTER TABLE negocios ADD COLUMN cuestionario_json LONGTEXT DEFAULT NULL"],
    ["SELECT cuestionario_fecha FROM negocios LIMIT 1", "ALTER TABLE negocios ADD COLUMN cuestionario_fecha DATETIME DEFAULT NULL"],

    ["SELECT dias_trabajo FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN dias_trabajo VARCHAR(50) DEFAULT '1,2,3,4,5,6'"],
    ["SELECT hora_apertura FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN hora_apertura VARCHAR(5) DEFAULT '09:00'"],
    ["SELECT hora_cierre FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN hora_cierre VARCHAR(5) DEFAULT '18:00'"],
    ["SELECT hora_descanso_inicio FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN hora_descanso_inicio VARCHAR(5) DEFAULT NULL"],
    ["SELECT hora_descanso_fin FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN hora_descanso_fin VARCHAR(5) DEFAULT NULL"],
    ["SELECT tipo_calendario FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN tipo_calendario VARCHAR(20) DEFAULT 'clasico'"],
    ["SELECT whatsapp_contacto FROM configuracion_web LIMIT 1", "ALTER TABLE configuracion_web ADD COLUMN whatsapp_contacto VARCHAR(50) DEFAULT ''"],

    ["SELECT tipo_servicio FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN tipo_servicio VARCHAR(30) DEFAULT 'calendario'"],
    ["SELECT capacidad FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN capacidad INT DEFAULT 1"],
    ["SELECT cupo_maximo FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN cupo_maximo INT DEFAULT 1"],
    ["SELECT profesional FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN profesional VARCHAR(255) DEFAULT ''"],
    ["SELECT color FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN color VARCHAR(30) DEFAULT '#d11149'"],
    ["SELECT email_profesional FROM servicios LIMIT 1", "ALTER TABLE servicios ADD COLUMN email_profesional VARCHAR(255) DEFAULT ''"],
    ["SELECT debe_cambiar_pass FROM usuarios LIMIT 1", "ALTER TABLE usuarios ADD COLUMN debe_cambiar_pass TINYINT(1) DEFAULT 0"],
];
foreach ($migrations as $mig) {
    try {
        $pdo->query($mig[0]);
    } catch (Throwable $e) {
        try {
            $pdo->exec($mig[1]);
        } catch (Throwable $ex) {}
    }
}
@file_put_contents($_cuestMigFlag, '1');
}

$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!is_array($data)) {
    echo json_encode(['success' => false, 'error' => 'Datos inválidos.']);
    exit;
}

// 1. Validar datos principales
$rubro = trim((string)($data['rubro'] ?? ''));
$rubroOtro = trim((string)($data['rubro_otro'] ?? ''));
if (strcasecmp($rubro, 'Otro') === 0 && $rubroOtro !== '') {
    $rubro = mb_substr($rubroOtro, 0, 100, 'UTF-8');
} else {
    $rubro = mb_substr($rubro, 0, 100, 'UTF-8');
}
if ($rubro === '') {
    echo json_encode(['success' => false, 'error' => 'Seleccioná el rubro o tipo de negocio.']);
    exit;
}

$modalidad = strtolower(trim((string)($data['modalidad'] ?? 'turnos')));
if (!in_array($modalidad, ['turnos', 'clases', 'ambos'], true)) {
    $modalidad = 'turnos';
}

$whatsapp = preg_replace('/[^\d+\s-]/', '', trim((string)($data['whatsapp'] ?? '')));
$whatsapp = mb_substr($whatsapp, 0, 45, 'UTF-8');

// 2. Validar días y horarios
$diasInput = $data['dias_trabajo'] ?? [];
if (is_string($diasInput)) {
    $diasArr = array_filter(array_map('trim', explode(',', $diasInput)), fn($v) => $v !== '');
} elseif (is_array($diasInput)) {
    $diasArr = $diasInput;
} else {
    $diasArr = [];
}
$validDays = [];
foreach ($diasArr as $d) {
    $dStr = (string)$d;
    if (preg_match('/^[0-6]$/', $dStr) && !in_array($dStr, $validDays, true)) {
        $validDays[] = $dStr;
    }
}
if (empty($validDays)) {
    echo json_encode(['success' => false, 'error' => 'Seleccioná al menos un día de atención.']);
    exit;
}
sort($validDays);
$diasStr = implode(',', $validDays);

$isValidTime = function ($t) {
    return is_string($t) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', trim($t));
};
$toMins = function ($t) {
    [$h, $m] = explode(':', $t);
    return ((int)$h * 60) + (int)$m;
};

$horaApertura = trim((string)($data['hora_apertura'] ?? '09:00'));
$horaCierre = trim((string)($data['hora_cierre'] ?? '18:00'));
if (!$isValidTime($horaApertura) || !$isValidTime($horaCierre)) {
    echo json_encode(['success' => false, 'error' => 'Ingresá horarios válidos de apertura y cierre (HH:MM).']);
    exit;
}
if ($toMins($horaCierre) <= $toMins($horaApertura)) {
    echo json_encode(['success' => false, 'error' => 'La hora de cierre debe ser posterior a la hora de apertura.']);
    exit;
}

$descInicio = trim((string)($data['hora_descanso_inicio'] ?? ''));
$descFin = trim((string)($data['hora_descanso_fin'] ?? ''));
if ($descInicio !== '' && $descFin !== '') {
    if (!$isValidTime($descInicio) || !$isValidTime($descFin) || $toMins($descFin) <= $toMins($descInicio)) {
        echo json_encode(['success' => false, 'error' => 'El horario de descanso es inválido (la hora de fin debe ser mayor al inicio).']);
        exit;
    }
} else {
    $descInicio = null;
    $descFin = null;
}

$tipoCalendario = strtolower(trim((string)($data['tipo_calendario'] ?? 'clasico')));
if ($tipoCalendario !== 'semanal') {
    $tipoCalendario = 'clasico';
}

// 3. Validar servicios
$rawServicios = is_array($data['servicios'] ?? null) ? $data['servicios'] : [];
$serviciosValidos = [];
foreach ($rawServicios as $s) {
    if (!is_array($s)) continue;
    $sNombre = mb_substr(trim((string)($s['nombre'] ?? '')), 0, 120, 'UTF-8');
    $sDur = (int)($s['duracion'] ?? 0);
    if ($sNombre === '' || $sDur <= 0) continue;
    $sDur = max(5, min(720, $sDur));
    $sPrecio = max(0, (float)str_replace(',', '.', (string)($s['precio'] ?? 0)));
    $sTipoRaw = strtolower(trim((string)($s['tipo_servicio'] ?? '')));
    if ($modalidad === 'clases') {
        $sTipo = 'alumnos';
    } elseif ($modalidad === 'turnos') {
        $sTipo = 'calendario';
    } else {
        $sTipo = ($sTipoRaw === 'alumnos' || $sTipoRaw === 'clase' || $sTipoRaw === 'clases') ? 'alumnos' : 'calendario';
    }
    $sCupo = ($sTipo === 'alumnos') ? max(2, (int)($s['cupo_maximo'] ?? 10)) : 1;
    $sProf = mb_substr(trim((string)($s['profesional'] ?? '')), 0, 120, 'UTF-8');
    $serviciosValidos[] = [
        'nombre' => $sNombre,
        'duracion' => $sDur,
        'precio' => $sPrecio,
        'tipo_servicio' => $sTipo,
        'cupo_maximo' => $sCupo,
        'profesional' => $sProf
    ];
}

// Permitir finalizar sin nuevos servicios solo si el negocio ya tiene servicios cargados
$stmtExistingCount = $pdo->prepare("SELECT COUNT(*) FROM servicios WHERE id_negocio = ?");
$stmtExistingCount->execute([$id_negocio]);
$existingSvcCount = (int)$stmtExistingCount->fetchColumn();

if (empty($serviciosValidos) && $existingSvcCount === 0) {
    echo json_encode(['success' => false, 'error' => 'Agregá al menos un servicio con nombre y duración para activar tu calendario.']);
    exit;
}

// 4. Parsear profesionales opcionales
$rawProfs = is_array($data['profesionales'] ?? null) ? $data['profesionales'] : [];
$profsInput = [];
foreach ($rawProfs as $p) {
    if (!is_array($p)) continue;
    $pNombre = mb_substr(trim((string)($p['nombre'] ?? '')), 0, 120, 'UTF-8');
    $pEmail = filter_var(trim((string)($p['email'] ?? '')), FILTER_SANITIZE_EMAIL);
    $pPass = trim((string)($p['password'] ?? ''));
    if ($pNombre === '' && $pEmail === '') continue;
    if ($pNombre === '' || !filter_var($pEmail, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(['success' => false, 'error' => "Revisá los datos del profesional '{$pNombre}' (nombre y correo válido requeridos)."]);
        exit;
    }
    $profsInput[] = [
        'nombre' => $pNombre,
        'email' => strtolower($pEmail),
        'password' => $pPass
    ];
}

$warnings = [];
$serviciosCreados = [];
$profsCreados = [];
$palette = ['#d11149', '#fc8712', '#2563eb', '#059669', '#7c3aed', '#0891b2'];

try {
    $pdo->beginTransaction();

    // A. Actualizar o insertar configuracion_web
    $stmtHasCfg = $pdo->prepare("SELECT id_negocio FROM configuracion_web WHERE id_negocio = ? LIMIT 1");
    $stmtHasCfg->execute([$id_negocio]);
    if ($stmtHasCfg->fetchColumn()) {
        $stmtUpdCfg = $pdo->prepare("
            UPDATE configuracion_web
            SET dias_trabajo = ?,
                hora_apertura = ?,
                hora_cierre = ?,
                hora_descanso_inicio = ?,
                hora_descanso_fin = ?,
                tipo_calendario = ?,
                whatsapp_contacto = CASE WHEN ? != '' THEN ? ELSE whatsapp_contacto END
            WHERE id_negocio = ?
        ");
        $stmtUpdCfg->execute([
            $diasStr,
            $horaApertura,
            $horaCierre,
            $descInicio,
            $descFin,
            $tipoCalendario,
            $whatsapp,
            $whatsapp,
            $id_negocio
        ]);
    } else {
        $stmtInsCfg = $pdo->prepare("
            INSERT INTO configuracion_web (id_negocio, dias_trabajo, hora_apertura, hora_cierre, hora_descanso_inicio, hora_descanso_fin, tipo_calendario, whatsapp_contacto)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmtInsCfg->execute([
            $id_negocio,
            $diasStr,
            $horaApertura,
            $horaCierre,
            $descInicio,
            $descFin,
            $tipoCalendario,
            $whatsapp
        ]);
    }

    // B. Dar de alta profesionales (si el plan lo permite)
    if (!empty($profsInput)) {
        $stmtBiz = $pdo->prepare("SELECT max_profesionales, plan FROM negocios WHERE id = ? FOR UPDATE");
        $stmtBiz->execute([$id_negocio]);
        $bizInfo = $stmtBiz->fetch(PDO::FETCH_ASSOC) ?: [];
        $planLower = strtolower((string)($bizInfo['plan'] ?? 'basico'));
        $isPremium = (strpos($planLower, 'premium') !== false || strpos($planLower, 'completo') !== false);
        $maxProfs = $isPremium ? 9999 : max(1, (int)($bizInfo['max_profesionales'] ?? 1));

        $stmtCountTeam = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio WHERE id_negocio = ?");
        $stmtCountTeam->execute([$id_negocio]);
        $currentTeamCount = (int)$stmtCountTeam->fetchColumn();

        foreach ($profsInput as $prof) {
            if ($currentTeamCount >= $maxProfs) {
                $warnings[] = "Se alcanzó el límite de profesionales de tu plan ({$maxProfs}). '{$prof['nombre']}' no fue agregado.";
                continue;
            }

            // Buscar si ya existe el usuario por email
            $stmtFindUser = $pdo->prepare("SELECT id FROM usuarios WHERE LOWER(email) = ? LIMIT 1");
            $stmtFindUser->execute([$prof['email']]);
            $existingUid = $stmtFindUser->fetchColumn();

            if ($existingUid) {
                $profUserId = (int)$existingUid;
            } else {
                $hasCustomPass = ($prof['password'] !== '' && strlen($prof['password']) >= 6);
                $plainPass = $hasCustomPass ? $prof['password'] : bin2hex(random_bytes(4));
                $hashPass = password_hash($plainPass, PASSWORD_DEFAULT);
                try {
                    $stmtInsUser = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, role, debe_cambiar_pass, fecha_creacion) VALUES (?, ?, ?, 'profesional', ?, NOW())");
                    $stmtInsUser->execute([$prof['nombre'], $prof['email'], $hashPass, $hasCustomPass ? 0 : 1]);
                } catch (Throwable $eRole) {
                    $stmtInsUser = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, fecha_creacion) VALUES (?, ?, ?, NOW())");
                    $stmtInsUser->execute([$prof['nombre'], $prof['email'], $hashPass]);
                }
                $profUserId = (int)$pdo->lastInsertId();
            }

            $stmtCheckLink = $pdo->prepare("SELECT id FROM personal_negocio WHERE id_negocio = ? AND id_usuario = ? LIMIT 1");
            $stmtCheckLink->execute([$id_negocio, $profUserId]);
            if ($stmtCheckLink->fetchColumn()) {
                $warnings[] = "'{$prof['email']}' ya formaba parte de tu equipo.";
                continue;
            }

            $stmtInsLink = $pdo->prepare("INSERT INTO personal_negocio (id_negocio, id_usuario, rol_en_local) VALUES (?, ?, 'profesional')");
            $stmtInsLink->execute([$id_negocio, $profUserId]);
            $currentTeamCount++;
            $profsCreados[] = [
                'nombre' => $prof['nombre'],
                'email' => $prof['email']
            ];
        }
    }

    // C. Crear servicios (evitando duplicados exactos por nombre en el mismo negocio)
    if (!empty($serviciosValidos)) {
        $stmtCheckSvc = $pdo->prepare("SELECT id FROM servicios WHERE id_negocio = ? AND LOWER(TRIM(nombre_servicio)) = LOWER(TRIM(?)) LIMIT 1");
        $stmtInsSvc = $pdo->prepare("
            INSERT INTO servicios (id_negocio, nombre_servicio, duracion_minutos, precio, tipo_servicio, capacidad, cupo_maximo, profesional, color)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $idxColor = 0;
        foreach ($serviciosValidos as $svc) {
            $stmtCheckSvc->execute([$id_negocio, $svc['nombre']]);
            if ($stmtCheckSvc->fetchColumn()) {
                $warnings[] = "El servicio '{$svc['nombre']}' ya existía y no se duplicó.";
                continue;
            }
            $color = $palette[$idxColor % count($palette)];
            $idxColor++;
            $stmtInsSvc->execute([
                $id_negocio,
                $svc['nombre'],
                $svc['duracion'],
                $svc['precio'],
                $svc['tipo_servicio'],
                $svc['cupo_maximo'],
                $svc['cupo_maximo'],
                $svc['profesional'],
                $color
            ]);
            $serviciosCreados[] = $svc;
        }
    }

    // D. Guardar resumen del cuestionario en negocios y marcar completado
    $fechaNow = date('Y-m-d H:i:s');
    $summary = [
        'rubro' => $rubro,
        'modalidad' => $modalidad,
        'whatsapp' => $whatsapp,
        'dias_trabajo' => $diasStr,
        'hora_apertura' => $horaApertura,
        'hora_cierre' => $horaCierre,
        'hora_descanso_inicio' => $descInicio,
        'hora_descanso_fin' => $descFin,
        'tipo_calendario' => $tipoCalendario,
        'servicios_creados' => $serviciosCreados,
        'profesionales_creados' => $profsCreados,
        'warnings' => $warnings,
        'fecha' => $fechaNow
    ];
    $summaryJson = json_encode($summary, JSON_UNESCAPED_UNICODE);

    $stmtUpdNeg = $pdo->prepare("UPDATE negocios SET rubro = ?, cuestionario_completado = 1, cuestionario_json = ?, cuestionario_fecha = NOW() WHERE id = ?");
    $stmtUpdNeg->execute([$rubro, $summaryJson, $id_negocio]);

    $pdo->commit();

    echo json_encode([
        'success' => true,
        'servicios_creados' => count($serviciosCreados),
        'profesionales_creados' => count($profsCreados),
        'warnings' => $warnings,
        'summary' => $summary
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Error en guardar_cuestionario.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'No pudimos guardar el cuestionario. Intentá nuevamente.']);
}
