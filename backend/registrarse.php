<?php
session_start();
header('Content-Type: application/json; charset=utf-8');
unset($_SESSION['is_demo']);
unset($_SESSION['demo_negocio_id']);
unset($_SESSION['ruta_negocio']);
require_once __DIR__ . '/conexion.php';

try { 
    $pdo->query("SELECT subdominio FROM negocios LIMIT 1"); 
} catch(Throwable $eSub) { 
    try { 
        $pdo->exec("ALTER TABLE negocios ADD COLUMN subdominio VARCHAR(100) DEFAULT NULL"); 
    } catch(Throwable $exSub) {} 
}

if (!class_exists('PHPMailer\PHPMailer\PHPMailer')) {
    if (file_exists(__DIR__ . '/phpmailer/Exception.php')) @require_once __DIR__ . '/phpmailer/Exception.php';
    if (file_exists(__DIR__ . '/phpmailer/PHPMailer.php')) @require_once __DIR__ . '/phpmailer/PHPMailer.php';
    if (file_exists(__DIR__ . '/phpmailer/SMTP.php')) @require_once __DIR__ . '/phpmailer/SMTP.php';
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
    exit;
}

$nombre_completo = trim($_POST['nombre_completo'] ?? '');
$email = trim(filter_var($_POST['email'] ?? '', FILTER_VALIDATE_EMAIL));
$password = trim($_POST['password'] ?? '');
$nombre_fantasia = trim($_POST['nombre_fantasia'] ?? '');
$acepta_terminos = isset($_POST['acepta_terminos']) && ($_POST['acepta_terminos'] === '1' || $_POST['acepta_terminos'] === 'true' || $_POST['acepta_terminos'] === 'on');

if (!$nombre_completo || !$email || !$password || !$nombre_fantasia) {
    echo json_encode(['success' => false, 'error' => 'Por favor completa todos los campos obligatorios.']);
    exit;
}

if (!$acepta_terminos) {
    echo json_encode(['success' => false, 'error' => 'Debes aceptar los Términos y Condiciones para crear una cuenta.']);
    exit;
}

if (strlen($password) < 6 || strlen($password) > 20) {
    echo json_encode(['success' => false, 'error' => 'La contraseña debe tener entre 6 y 20 caracteres.']);
    exit;
}

$plan = trim($_POST['plan'] ?? 'Básico');
$max_profesionales = max(1, (int)($_POST['max_profesionales'] ?? 1));
$hora_apertura = trim($_POST['hora_apertura'] ?? '09:00');
$hora_cierre = trim($_POST['hora_cierre'] ?? '19:00');
$hora_descanso_inicio = trim($_POST['hora_descanso_inicio'] ?? '');
$hora_descanso_fin = trim($_POST['hora_descanso_fin'] ?? '');
$dias_trabajo = trim($_POST['dias_trabajo'] ?? '1,2,3,4,5,6');

try {
    // 1. Verificar si el email ya existe
    $stmtCheck = $pdo->prepare("SELECT id, role FROM usuarios WHERE LOWER(TRIM(email)) = LOWER(TRIM(:email)) LIMIT 1");
    $stmtCheck->execute(['email' => $email]);
    $existingUser = $stmtCheck->fetch(PDO::FETCH_ASSOC);

    if ($existingUser) {
        $uId = (int)$existingUser['id'];
        $stmtBizCount = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio pn JOIN negocios n ON pn.id_negocio = n.id WHERE pn.id_usuario = ? AND (n.estado_pago != 'eliminado' AND n.fecha_eliminado IS NULL)");
        $stmtBizCount->execute([$uId]);
        $activeBizCount = (int)$stmtBizCount->fetchColumn();

        if ($activeBizCount > 0) {
            echo json_encode(['success' => false, 'error' => 'El correo electrónico ya se encuentra registrado. Por el momento, un emprendedor puede registrar únicamente 1 negocio como dueño.']);
            exit;
        } else {
            // El usuario anterior quedó huérfano porque su negocio fue purgado/eliminado
            try {
                $pdo->prepare("DELETE FROM personal_negocio WHERE id_usuario = ?")->execute([$uId]);
                $pdo->prepare("DELETE FROM usuarios WHERE id = ? AND (role IS NULL OR role != 'superadmin')")->execute([$uId]);
            } catch(Throwable $eClean) {}
        }
    }

    // 2. Generar slug único para la web del negocio
    if (!function_exists('slugify')) {
        function slugify($text) {
            $text = mb_strtolower(trim($text), 'UTF-8');
            $text = preg_replace('/[áàäâã]/u', 'a', $text);
            $text = preg_replace('/[éèëê]/u', 'e', $text);
            $text = preg_replace('/[íìïî]/u', 'i', $text);
            $text = preg_replace('/[óòöôõ]/u', 'o', $text);
            $text = preg_replace('/[úùüû]/u', 'u', $text);
            $text = preg_replace('/[ñ]/u', 'n', $text);
            $text = preg_replace('/[ç]/u', 'c', $text);
            $text = preg_replace('/[^a-z0-9]+/u', '-', $text);
            $text = trim($text, '-');
            return empty($text) ? 'n-a' : $text;
        }
    }

    $rutaParam = trim($_POST['ruta'] ?? '');
    if (!empty($rutaParam)) {
        $ruta = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower($rutaParam));
        $ruta = trim($ruta, '-');
        if (strlen($ruta) < 3) {
            echo json_encode(['success' => false, 'error' => 'La dirección web debe contener al menos 3 caracteres (solo letras, números y guiones).']);
            exit;
        }
        $stmtRuta = $pdo->prepare("SELECT id FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = :ruta) LIMIT 1");
        $stmtRuta->execute(['ruta' => $ruta]);
        if ($stmtRuta->fetch()) {
            echo json_encode(['success' => false, 'error' => "La dirección web '$ruta' ya está en uso por otro negocio. Por favor elige otra."]);
            exit;
        }
    } else {
        $baseRuta = slugify($nombre_fantasia);
        $ruta = $baseRuta;
        $count = 1;
        while (true) {
            $stmtRuta = $pdo->prepare("SELECT id FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = :ruta) LIMIT 1");
            $stmtRuta->execute(['ruta' => $ruta]);
            if (!$stmtRuta->fetch()) break;
            $ruta = $baseRuta . '-' . $count;
            $count++;
        }
    }

    // 3. Obtener días de prueba por defecto configurados por el Super Admin
    $diasPrueba = 30;
    try {
        $stmtConfig = $pdo->query("SELECT COALESCE(dias_prueba_defecto, 30) FROM configuracion_global WHERE id = 1 LIMIT 1");
        if ($stmtConfig) {
            $val = $stmtConfig->fetchColumn();
            if ($val && (int)$val > 0) $diasPrueba = (int)$val;
        }
    } catch (Exception $e) {}

    // =========================================================================
    // AUTO-MIGRACIÓN DE TABLAS Y COLUMNAS (ANTES DE LA TRANSACCIÓN)
    // Las sentencias DDL (CREATE/ALTER) realizan un AUTO-COMMIT IMPLÍCITO en MySQL.
    // Por ello DEBEN ejecutarse estrictamente ANTES de $pdo->beginTransaction().
    // =========================================================================
    try { $pdo->query("SELECT codigo_verificacion FROM usuarios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE usuarios ADD COLUMN codigo_verificacion VARCHAR(10) DEFAULT NULL"); }

    try { $pdo->query("SELECT verificacion_expira FROM usuarios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE usuarios ADD COLUMN verificacion_expira DATETIME DEFAULT NULL"); }

    try { $pdo->query("SELECT email_verificado FROM usuarios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE usuarios ADD COLUMN email_verificado TINYINT DEFAULT 0"); }

    try { $pdo->query("SELECT fecha_creacion FROM usuarios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE usuarios ADD COLUMN fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP"); }

    $codigo_descuento_input = trim($_POST['codigo_descuento'] ?? '');

    try { $pdo->query("SELECT plan FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN plan VARCHAR(50) DEFAULT 'Básico'"); }

    try { $pdo->query("SELECT max_profesionales FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN max_profesionales INT DEFAULT 1"); }

    try { $pdo->query("SELECT estado_pago FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN estado_pago VARCHAR(50) DEFAULT 'prueba'"); }

    try { $pdo->query("SELECT fecha_alta FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_alta DATETIME DEFAULT CURRENT_TIMESTAMP"); }

    try { $pdo->query("SELECT dias_prueba FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN dias_prueba INT DEFAULT 15"); }

    try { $pdo->query("SELECT codigo_descuento FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN codigo_descuento VARCHAR(50) DEFAULT NULL"); }

    try { $pdo->query("SELECT precio_pactado FROM negocios LIMIT 1"); } 
    catch(Exception $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN precio_pactado DECIMAL(10,2) DEFAULT NULL"); } catch(Exception $ex) {} }

    try { $pdo->query("SELECT fecha_precio_pactado FROM negocios LIMIT 1"); } 
    catch(Exception $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_precio_pactado DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Exception $ex) {} }

    try { $pdo->query("SELECT aviso_cambio_precio FROM negocios LIMIT 1"); } 
    catch(Exception $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN aviso_cambio_precio TINYINT(1) DEFAULT 0"); } catch(Exception $ex) {} }

    try { $pdo->query("SELECT descuento_aplicado_pct FROM negocios LIMIT 1"); } 
    catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN descuento_aplicado_pct INT DEFAULT 0"); }

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `codigos_descuento` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `codigo` VARCHAR(50) UNIQUE NOT NULL,
            `descuento_porcentaje` INT NOT NULL DEFAULT 10,
            `descripcion` TEXT DEFAULT NULL,
            `activo` TINYINT DEFAULT 1,
            `usos_count` INT DEFAULT 0,
            `fecha_creacion` DATETIME DEFAULT CURRENT_TIMESTAMP
        )");
    } catch(Exception $e) {}

    // Validar código de descuento si fue enviado
    $codigoCanjeado = null;
    $descuentoPct = 0;
    if (!empty($codigo_descuento_input)) {
        $codigoClean = strtoupper(preg_replace('/[^a-zA-Z0-9_-]/', '', $codigo_descuento_input));
        $stmtCupon = $pdo->prepare("SELECT id, codigo, descuento_porcentaje FROM codigos_descuento WHERE UPPER(codigo) = ? AND activo = 1 LIMIT 1");
        $stmtCupon->execute([$codigoClean]);
        $cupon = $stmtCupon->fetch(PDO::FETCH_ASSOC);
        if ($cupon) {
            $codigoCanjeado = $cupon['codigo'];
            $descuentoPct = (int)$cupon['descuento_porcentaje'];
            try {
                $pdo->prepare("UPDATE codigos_descuento SET usos_count = usos_count + 1 WHERE id = ?")->execute([$cupon['id']]);
            } catch(Exception $exCount) {}
        }
    }

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS configuracion_web (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_negocio INT NOT NULL,
            titulo_banner VARCHAR(255) DEFAULT NULL,
            subtitulo_banner TEXT DEFAULT NULL,
            color_primario VARCHAR(20) DEFAULT '#d11149',
            limite_eliminacion_dias INT DEFAULT 30,
            hora_apertura VARCHAR(10) DEFAULT '09:00',
            hora_cierre VARCHAR(10) DEFAULT '19:00',
            hora_descanso_inicio VARCHAR(10) DEFAULT NULL,
            hora_descanso_fin VARCHAR(10) DEFAULT NULL,
            dias_trabajo VARCHAR(50) DEFAULT '1,2,3,4,5,6',
            UNIQUE KEY (id_negocio)
        )");
    } catch(Exception $e) {}

    $configWebCols = [
        'titulo_banner' => 'VARCHAR(255) DEFAULT NULL',
        'subtitulo_banner' => 'TEXT DEFAULT NULL',
        'color_primario' => "VARCHAR(20) DEFAULT '#d11149'",
        'color_secundario' => "VARCHAR(20) DEFAULT '#fc8712'",
        'color_primario_web' => "VARCHAR(20) DEFAULT '#d11149'",
        'color_secundario_web' => "VARCHAR(20) DEFAULT '#fc8712'",
        'limite_eliminacion_dias' => 'INT DEFAULT 30',
        'hora_apertura' => "VARCHAR(10) DEFAULT '09:00'",
        'hora_cierre' => "VARCHAR(10) DEFAULT '19:00'",
        'hora_descanso_inicio' => 'VARCHAR(10) DEFAULT NULL',
        'hora_descanso_fin' => 'VARCHAR(10) DEFAULT NULL',
        'dias_trabajo' => "VARCHAR(50) DEFAULT '1,2,3,4,5,6'",
        'horarios_detallados_json' => 'LONGTEXT DEFAULT NULL',
        'intervalo_turnos' => "VARCHAR(50) DEFAULT 'servicio'",
        'tiempo_entre_turnos' => 'INT DEFAULT 0'
    ];

    foreach ($configWebCols as $col => $def) {
        try { $pdo->query("SELECT $col FROM configuracion_web LIMIT 1"); }
        catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN $col $def"); }
    }

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS notificaciones_admin (
            id INT AUTO_INCREMENT PRIMARY KEY, 
            segmento VARCHAR(100), 
            mensaje TEXT, 
            id_negocio INT NULL,
            fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
            leida BOOLEAN DEFAULT FALSE
        )");
    } catch (Exception $eNotif) {}

    // INICIAR TRANSACCIÓN DML (SOLO INSERTS/UPDATES DE DATOS)
    $pdo->beginTransaction();

    // 4. Crear usuario (código de verificación se enviará bajo demanda al hacer clic en Verificar Correo)
    $hashPass = password_hash($password, PASSWORD_DEFAULT);
    $stmtUser = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, codigo_verificacion, verificacion_expira, email_verificado, fecha_creacion) VALUES (:nombre, :email, :pass, NULL, NULL, 0, NOW())");
    $stmtUser->execute([
        'nombre' => $nombre_completo,
        'email' => $email,
        'pass' => $hashPass
    ]);
    $idUsuario = $pdo->lastInsertId();

    // 5. Crear negocio con plan, límite de profesionales, días de prueba fijos al alta y código de descuento
    // Resolver precio pactado al momento de alta para garantizar congelamiento en el próximo ciclo
    $precioPactadoAlta = 8889.0;
    try {
        $stmtCfgGlobal = $pdo->query("SELECT precio_basico, precio_intermedio, precio_premium, descuento_porcentaje, descuento_hasta FROM configuracion_global ORDER BY id ASC LIMIT 1");
        $cfgGAlta = $stmtCfgGlobal ? $stmtCfgGlobal->fetch(PDO::FETCH_ASSOC) : null;
        if ($cfgGAlta) {
            $pLower = strtolower($plan);
            if (strpos($pLower, 'premium') !== false) {
                $basePremAlta = (!empty($cfgGAlta['precio_premium']) && round((float)$cfgGAlta['precio_premium']) != 16667)
                    ? (float)$cfgGAlta['precio_premium']
                    : 35000.0;
                $max_profesionales = 999; // Profesionales ilimitados en Plan Premium
                $discPctPrem = isset($cfgGAlta['descuento_porcentaje']) ? (int)$cfgGAlta['descuento_porcentaje'] : 10;
                if (!empty($cfgGAlta['descuento_hasta']) && strtotime($cfgGAlta['descuento_hasta']) < time()) {
                    $discPctPrem = 0;
                }
                if ($descuentoPct > 0) {
                    $discPctPrem = max($discPctPrem, $descuentoPct);
                }
                $precioPactadoAlta = round($basePremAlta * (100 - $discPctPrem) / 100);
            } else {
                if (strpos($pLower, 'profesional') !== false || strpos($pLower, 'intermedio') !== false) {
                    $rawBaseAlta = (float)($cfgGAlta['precio_intermedio'] ?? 11111);
                } else {
                    $rawBaseAlta = (float)($cfgGAlta['precio_basico'] ?? 8889);
                }

                $discPctAlta = isset($cfgGAlta['descuento_porcentaje']) ? (int)$cfgGAlta['descuento_porcentaje'] : 10;
                if (!empty($cfgGAlta['descuento_hasta']) && strtotime($cfgGAlta['descuento_hasta']) < time()) {
                    $discPctAlta = 0;
                }
                if ($descuentoPct > 0) {
                    $discPctAlta = max($discPctAlta, $descuentoPct);
                }

                $precioUno = round($rawBaseAlta * (100 - $discPctAlta) / 100);
                $profCountAlta = max(1, (int)$max_profesionales);
                if ($profCountAlta === 1) {
                    $precioPactadoAlta = $precioUno;
                } else {
                    $volDiscAlta = min(50, $profCountAlta * 5); // 5% por profesional
                    $precioPactadoAlta = round(($precioUno * $profCountAlta) * (1 - $volDiscAlta / 100));
                }
            }
        }
    } catch(Throwable $eCfgG) {}

    $stmtNegocio = $pdo->prepare("INSERT INTO negocios (nombre_fantasia, ruta, plan, max_profesionales, estado_pago, dias_prueba, codigo_descuento, descuento_aplicado_pct, precio_pactado, fecha_precio_pactado, fecha_alta) VALUES (:nombre, :ruta, :plan, :max_p, 'prueba', :dias_p, :cod_desc, :pct_desc, :precio_pactado, NOW(), NOW())");
    $stmtNegocio->execute([
        'nombre' => $nombre_fantasia,
        'ruta' => $ruta,
        'plan' => $plan,
        'max_p' => $max_profesionales,
        'dias_p' => $diasPrueba,
        'cod_desc' => $codigoCanjeado,
        'pct_desc' => $descuentoPct,
        'precio_pactado' => $precioPactadoAlta
    ]);
    $idNegocio = $pdo->lastInsertId();

    // 6. Vincular usuario con negocio como admin del local
    $stmtPersonal = $pdo->prepare("INSERT INTO personal_negocio (id_usuario, id_negocio, rol_en_local) VALUES (:id_u, :id_n, 'admin')");
    $stmtPersonal->execute(['id_u' => $idUsuario, 'id_n' => $idNegocio]);

    // 7. Crear configuración inicial del negocio con horarios de calendario predeterminados
    $hora_apertura = !empty($_POST['hora_apertura']) ? trim($_POST['hora_apertura']) : '09:00:00';
    $hora_cierre = !empty($_POST['hora_cierre']) ? trim($_POST['hora_cierre']) : '18:00:00';
    $hora_descanso_inicio = !empty($_POST['hora_descanso_inicio']) ? trim($_POST['hora_descanso_inicio']) : null;
    $hora_descanso_fin = !empty($_POST['hora_descanso_fin']) ? trim($_POST['hora_descanso_fin']) : null;
    $dias_trabajo = !empty($_POST['dias_trabajo']) ? trim($_POST['dias_trabajo']) : '1,2,3,4,5';

    $horarios_detallados_raw = isset($_POST['horarios_detallados_json']) ? trim($_POST['horarios_detallados_json']) : null;
    
    // Mapeo exhaustivo de texto a clave numérica estándar (1=Lunes .. 6=Sábado, 0=Domingo)
    $diasMapTextToNum = [
        'lunes' => '1', 'martes' => '2', 'miercoles' => '3', 'miércoles' => '3',
        'jueves' => '4', 'viernes' => '5', 'sabado' => '6', 'sábado' => '6',
        'domingo' => '0',
        'lun' => '1', 'mar' => '2', 'mie' => '3', 'jue' => '4', 'vie' => '5', 'sab' => '6', 'dom' => '0',
        '1' => '1', '2' => '2', '3' => '3', '4' => '4', '5' => '5', '6' => '6', '0' => '0'
    ];

    $normDetallados = [];
    if (!empty($horarios_detallados_raw) && $horarios_detallados_raw !== '{}') {
        $parsed = json_decode($horarios_detallados_raw, true);
        if (is_array($parsed)) {
            foreach ($parsed as $k => $val) {
                $targetKey = $diasMapTextToNum[strtolower(trim((string)$k))] ?? (string)$k;
                $normDetallados[$targetKey] = $val;
            }
        }
    }

    $diasArr = explode(',', $dias_trabajo);
    $hasDescansoValido = !empty($hora_descanso_inicio) && !empty($hora_descanso_fin) && 
                         ($hora_apertura < $hora_descanso_inicio) && 
                         ($hora_descanso_inicio < $hora_descanso_fin) && 
                         ($hora_descanso_fin < $hora_cierre);

    // Si no vino personalizado o faltan días, autogenerar la estructura completa con las claves numéricas
    if (empty($normDetallados)) {
        foreach (['1', '2', '3', '4', '5', '6', '0'] as $num) {
            $activo = in_array((string)$num, $diasArr, true);
            if ($hasDescansoValido) {
                $normDetallados[$num] = [
                    'activo' => $activo,
                    'tramos' => [
                        ['inicio' => $hora_apertura, 'fin' => $hora_descanso_inicio],
                        ['inicio' => $hora_descanso_fin, 'fin' => $hora_cierre]
                    ]
                ];
            } else {
                $normDetallados[$num] = [
                    'activo' => $activo,
                    'tramos' => [
                        ['inicio' => $hora_apertura, 'fin' => $hora_cierre]
                    ]
                ];
            }
        }
    }

    $horarios_detallados_json = (!empty($normDetallados)) ? json_encode($normDetallados, JSON_UNESCAPED_UNICODE) : null;

    try {
        $stmtConfigWeb = $pdo->prepare("INSERT INTO configuracion_web 
            (id_negocio, titulo_banner, subtitulo_banner, color_primario, color_secundario, color_primario_web, color_secundario_web, limite_eliminacion_dias, hora_apertura, hora_cierre, hora_descanso_inicio, hora_descanso_fin, dias_trabajo, horarios_detallados_json, intervalo_turnos, tiempo_entre_turnos) 
            VALUES (:id_n, :titulo, 'Bienvenido a nuestra agenda online', '#d11149', '#fc8712', '#d11149', '#fc8712', 30, :h_ap, :h_ci, :h_di, :h_df, :dias, :h_detallados, 'servicio', 0)
            ON DUPLICATE KEY UPDATE 
            titulo_banner = COALESCE(VALUES(titulo_banner), titulo_banner),
            color_primario = COALESCE(color_primario, VALUES(color_primario)),
            color_secundario = COALESCE(color_secundario, VALUES(color_secundario)),
            color_primario_web = COALESCE(color_primario_web, VALUES(color_primario_web)),
            color_secundario_web = COALESCE(color_secundario_web, VALUES(color_secundario_web)),
            hora_apertura = VALUES(hora_apertura),
            hora_cierre = VALUES(hora_cierre),
            hora_descanso_inicio = VALUES(hora_descanso_inicio),
            hora_descanso_fin = VALUES(hora_descanso_fin),
            dias_trabajo = VALUES(dias_trabajo),
            horarios_detallados_json = VALUES(horarios_detallados_json)");
        $stmtConfigWeb->execute([
            'id_n' => $idNegocio,
            'titulo' => $nombre_fantasia,
            'h_ap' => $hora_apertura,
            'h_ci' => $hora_cierre,
            'h_di' => $hora_descanso_inicio ?: null,
            'h_df' => $hora_descanso_fin ?: null,
            'dias' => $dias_trabajo,
            'h_detallados' => $horarios_detallados_json
        ]);
    } catch (Exception $eConfig) {
        error_log("Aviso config web no crítica: " . $eConfig->getMessage());
    }

    // 8. Auto-insertar turnos de demostración ÚNICAMENTE para la cuenta DEMO
    if ($ruta === 'demo' || strtolower($email) === 'demo@agendatina.site') {
        try {
            $demoTurnos = [
                ['cliente' => 'María González', 'tel' => '1123456789', 'email' => 'maria@gmail.com', 'servicio' => 'Corte & Peinado', 'monto' => 4500, 'offset' => 0, 'hora' => '10:00:00', 'estado' => 'confirmado'],
                ['cliente' => 'Carlos Rodríguez', 'tel' => '1198765432', 'email' => 'carlos@gmail.com', 'servicio' => 'Perfilado de Barba', 'monto' => 3000, 'offset' => 0, 'hora' => '11:30:00', 'estado' => 'confirmado'],
                ['cliente' => 'Ana Martínez', 'tel' => '1155443322', 'email' => 'ana@gmail.com', 'servicio' => 'Manicura Rusa', 'monto' => 3800, 'offset' => 0, 'hora' => '16:00:00', 'estado' => 'pendiente'],
                ['cliente' => 'Lucía Fernández', 'tel' => '1166778899', 'email' => 'lucia@gmail.com', 'servicio' => 'Limpieza Facial Profunda', 'monto' => 5200, 'offset' => 1, 'hora' => '09:30:00', 'estado' => 'confirmado'],
                ['cliente' => 'Diego López', 'tel' => '1133221100', 'email' => 'diego@gmail.com', 'servicio' => 'Diseño de Cejas & Barba', 'monto' => 3500, 'offset' => 1, 'hora' => '15:00:00', 'estado' => 'confirmado']
            ];

            $stmtTurno = $pdo->prepare("INSERT INTO turnos (id_negocio, cliente_nombre, cliente_telefono, cliente_email, servicio, precio, fecha, hora, estado, creado_en) VALUES (:id_n, :cli, :tel, :email, :serv, :precio, :fecha, :hora, :estado, NOW())");

            foreach ($demoTurnos as $t) {
                $fechaCalculada = date('Y-m-d', strtotime('+' . $t['offset'] . ' days'));
                $stmtTurno->execute([
                    'id_n' => $idNegocio,
                    'cli' => $t['cliente'],
                    'tel' => $t['tel'],
                    'email' => $t['email'],
                    'serv' => $t['servicio'],
                    'precio' => $t['monto'],
                    'fecha' => $fechaCalculada,
                    'hora' => $t['hora'],
                    'estado' => $t['estado']
                ]);
            }
        } catch (Exception $eTurnos) {
            error_log("Aviso turnos demo no críticos: " . $eTurnos->getMessage());
        }
    }

    // Guardar notificación para el SuperAdmin
    try {
        $stmtNotifAdmin = $pdo->prepare("INSERT INTO notificaciones_admin (segmento, mensaje, id_negocio, nombre_negocio, id_usuario, nombre_usuario, email_usuario, rol_usuario) VALUES ('Nuevo Registro', ?, ?, ?, ?, ?, ?, 'dueño')");
        $stmtNotifAdmin->execute(["Nuevo emprendedor registrado: {$nombre_completo} ({$email}) - Negocio: {$nombre_fantasia} (Plan: {$plan})", $idNegocio, $nombre_fantasia, $idUsuario, $nombre_completo, $email]);
    } catch (Exception $eNotifAdmin) {}

    $pdo->commit();

    // 9. Enviar mails de confirmación (Al usuario con su bienvenida y al SuperAdmin de forma independiente)
    // 9a. Mail de bienvenida al usuario
    if (class_exists('PHPMailer\PHPMailer\PHPMailer')) {
        try {
            $mail = new PHPMailer\PHPMailer\PHPMailer(true);
            $mail->isSMTP();
            $mail->Host       = !empty($_ENV['SMTP_HOST']) ? trim((string)$_ENV['SMTP_HOST']) : 'localhost';
            $mail->SMTPAuth   = true;
            $mail->Username   = !empty($_ENV['SMTP_USER']) ? trim((string)$_ENV['SMTP_USER']) : 'no-reply@agendatina.site';
            $mail->Password   = !empty($_ENV['SMTP_PASS']) ? (string)$_ENV['SMTP_PASS'] : 'Tlqb*Er0kQ';
            $mail->SMTPSecure = PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
            $mail->Port       = !empty($_ENV['SMTP_PORT']) ? (int)$_ENV['SMTP_PORT'] : 587;
            $mail->CharSet    = 'UTF-8';
            $mail->Timeout    = 15;
            $mail->SMTPOptions = array('ssl' => array('verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true));

            $mail->setFrom('no-reply@agendatina.site', 'Agendatina');
            $mail->addAddress($email, $nombre_completo);
            $mail->isHTML(true);
            $mail->Subject = "¡Bienvenido a Agendatina! - $nombre_fantasia";
            $mail->Body = "<div style='font-family: Arial, sans-serif; padding: 25px; color: #1e293b; max-width: 550px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px;'><h2 style='color: #D11149; margin-top: 0;'>¡Bienvenido a Agendatina!</h2><p>Hola <strong>$nombre_completo</strong>, tu cuenta de negocio para <strong>$nombre_fantasia</strong> ha sido creada exitosamente.</p><p style='color: #475569;'>Para verificar tu casilla de correo electrónico y activar todas las funciones, ingresa a tu panel de control y haz clic en el botón <strong>'Verificar Correo'</strong> para recibir tu código de 6 dígitos.</p><div style='margin-top: 25px; text-align: center;'><a href='https://agendatina.site/login.html' style='background-color: #D11149; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;'>Ingresar a mi Panel</a></div></div>";
            $mail->send();
        } catch (\Throwable $mEx) {
            error_log("Error al enviar correo de bienvenida al usuario: " . $mEx->getMessage());
        }
    }

    // 9b. Aviso inmediato por email al SuperAdmin cada vez que se crea una cuenta real
    $esCuentaDemo = ($ruta === 'demo' || strtolower($email) === 'demo@agendatina.site' || strpos((string)$ruta, 'demo-') === 0);
    if (!$esCuentaDemo) {
        date_default_timezone_set('America/Argentina/Buenos_Aires');
        $superAdminEmail = !empty($_ENV['SUPERADMIN_EMAIL']) ? trim((string)$_ENV['SUPERADMIN_EMAIL']) : 'valochoaolguin@gmail.com';
        $precioFormat = number_format($precioPactadoAlta, 0, ',', '.');
        $safeNombre = htmlspecialchars($nombre_completo, ENT_QUOTES, 'UTF-8');
        $safeEmail = htmlspecialchars($email, ENT_QUOTES, 'UTF-8');
        $safeBiz = htmlspecialchars($nombre_fantasia, ENT_QUOTES, 'UTF-8');
        $safeRuta = htmlspecialchars($ruta, ENT_QUOTES, 'UTF-8');
        $safePlan = htmlspecialchars($plan, ENT_QUOTES, 'UTF-8');
        $fechaRegistroFmt = date('d/m/Y H:i');
        $descHtml = !empty($codigoDescuento)
            ? "<p style='margin:6px 0;'><strong>Cupón aplicado:</strong> " . htmlspecialchars($codigoDescuento, ENT_QUOTES, 'UTF-8') . " ({$descuentoAplicadoPct}% OFF)</p>"
            : "";
        $descTxt = !empty($codigoDescuento) ? "\nCupon aplicado: {$codigoDescuento} ({$descuentoAplicadoPct}% OFF)" : "";

        $subjectAdmin = "Nueva cuenta creada en Agendatina: {$nombre_fantasia} ({$plan})";
        $bodyAdmin = "
            <div style='font-family:Arial,Helvetica,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;'>
                <div style='background:linear-gradient(90deg,#D11149,#FC8712);padding:20px 24px;color:#ffffff;'>
                    <p style='margin:0;font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:.9;'>Nuevo Registro en Agendatina</p>
                    <h2 style='margin:6px 0 0;font-size:20px;'>{$safeBiz}</h2>
                </div>
                <div style='padding:22px 24px;color:#1e293b;font-size:14px;line-height:1.5;'>
                    <p style='margin:0 0 12px;'>Se acaba de registrar una nueva cuenta el <strong>{$fechaRegistroFmt} hs</strong>:</p>
                    <div style='background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;'>
                        <p style='margin:6px 0;'><strong>Titular:</strong> {$safeNombre}</p>
                        <p style='margin:6px 0;'><strong>Email:</strong> {$safeEmail}</p>
                        <p style='margin:6px 0;'><strong>Emprendimiento:</strong> {$safeBiz}</p>
                        <p style='margin:6px 0;'><strong>Enlace público:</strong> <a href='https://agendatina.site/{$safeRuta}' style='color:#D11149;font-weight:bold;'>agendatina.site/{$safeRuta}</a></p>
                        <p style='margin:6px 0;'><strong>Plan elegido:</strong> {$safePlan} ({$max_profesionales} prof.)</p>
                        <p style='margin:6px 0;'><strong>Precio pactado:</strong> \${$precioFormat} / mes · Prueba gratuita: {$diasPrueba} días</p>
                        {$descHtml}
                    </div>
                    <div style='margin-top:20px;text-align:center;'>
                        <a href='https://agendatina.site/admin/empresas.html' style='background-color:#D11149;color:#ffffff;padding:11px 22px;text-decoration:none;border-radius:10px;font-weight:bold;display:inline-block;font-size:13px;'>Ver en Panel SuperAdmin</a>
                    </div>
                </div>
            </div>
        ";
        $altBodyAdmin = "Nuevo registro en Agendatina ({$fechaRegistroFmt} hs)\n"
            . "Titular: {$nombre_completo}\n"
            . "Email: {$email}\n"
            . "Emprendimiento: {$nombre_fantasia}\n"
            . "Enlace: https://agendatina.site/{$ruta}\n"
            . "Plan: {$plan} ({$max_profesionales} prof.)\n"
            . "Precio pactado: \${$precioFormat} / mes - Prueba gratuita: {$diasPrueba} dias{$descTxt}\n"
            . "Panel SuperAdmin: https://agendatina.site/admin/empresas.html";

        $enviadoAdmin = false;
        if (class_exists('PHPMailer\PHPMailer\PHPMailer')) {
            try {
                $mailAdmin = new PHPMailer\PHPMailer\PHPMailer(true);
                $mailAdmin->isSMTP();
                $mailAdmin->Host       = !empty($_ENV['SMTP_HOST']) ? trim((string)$_ENV['SMTP_HOST']) : 'localhost';
                $mailAdmin->SMTPAuth   = true;
                $mailAdmin->Username   = !empty($_ENV['SMTP_USER']) ? trim((string)$_ENV['SMTP_USER']) : 'no-reply@agendatina.site';
                $mailAdmin->Password   = !empty($_ENV['SMTP_PASS']) ? (string)$_ENV['SMTP_PASS'] : 'Tlqb*Er0kQ';
                $mailAdmin->SMTPSecure = PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
                $mailAdmin->Port       = !empty($_ENV['SMTP_PORT']) ? (int)$_ENV['SMTP_PORT'] : 587;
                $mailAdmin->CharSet    = 'UTF-8';
                $mailAdmin->Timeout    = 15;
                $mailAdmin->SMTPOptions = array('ssl' => array('verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true));

                $mailAdmin->setFrom('no-reply@agendatina.site', 'Agendatina');
                $mailAdmin->addAddress($superAdminEmail);
                $mailAdmin->addReplyTo($email, $nombre_completo);
                $mailAdmin->isHTML(true);
                $mailAdmin->Subject = $subjectAdmin;
                $mailAdmin->Body    = $bodyAdmin;
                $mailAdmin->AltBody = $altBodyAdmin;
                $mailAdmin->send();
                $enviadoAdmin = true;
            } catch (\Throwable $mAdminEx) {
                error_log("Error PHPMailer al enviar aviso de registro al SuperAdmin ({$superAdminEmail}): " . $mAdminEx->getMessage());
            }
        }

        if (!$enviadoAdmin) {
            try {
                $headersAdmin = "MIME-Version: 1.0\r\n"
                    . "Content-type: text/html; charset=UTF-8\r\n"
                    . "From: Agendatina <no-reply@agendatina.site>\r\n"
                    . "Reply-To: {$email}\r\n"
                    . "X-Mailer: PHP/" . phpversion();
                $encodedSubject = '=?UTF-8?B?' . base64_encode($subjectAdmin) . '?=';
                if (!@mail($superAdminEmail, $encodedSubject, $bodyAdmin, $headersAdmin)) {
                    error_log("Error fallback mail() al enviar aviso de registro al SuperAdmin ({$superAdminEmail})");
                }
            } catch (\Throwable $mFallbackEx) {
                error_log("Excepcion fallback mail() aviso SuperAdmin: " . $mFallbackEx->getMessage());
            }
        }
    }

    // 10. Iniciar sesión automática
    $_SESSION['user_id'] = $idUsuario;
    $_SESSION['email'] = $email;
    $_SESSION['nombre_completo'] = $nombre_completo;
    $_SESSION['id_negocio'] = $idNegocio;
    $_SESSION['nombre_negocio'] = $nombre_fantasia;
    $_SESSION['ruta_negocio'] = $ruta;
    $_SESSION['rol_en_local'] = 'admin';

    session_write_close();
    echo json_encode(['success' => true, 'redirect' => 'dashboard.html?welcome=1', 'message' => "¡Cuenta creada exitosamente! Cuentas con {$diasPrueba} días de prueba gratuita."]);
} catch (Throwable $e) {
    try {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
    } catch (Throwable $rollEx) {}
    error_log("Error en registrarse.php: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'No se pudo completar el registro debido a un error del servidor. Por favor intenta más tarde.']);
}
?>
