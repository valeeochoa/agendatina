<?php
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/conexion.php';

// Auto-crear tabla de clientes_negocio si no existe
try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS clientes_negocio (
            id INT AUTO_INCREMENT PRIMARY KEY,
            id_negocio INT NOT NULL,
            nombre_completo VARCHAR(255) NOT NULL,
            email VARCHAR(255) NOT NULL,
            telefono VARCHAR(50) DEFAULT '',
            password VARCHAR(255) DEFAULT NULL,
            pases_disponibles INT DEFAULT 0,
            pases_totales INT DEFAULT 0,
            fecha_vencimiento DATE DEFAULT NULL,
            notas TEXT DEFAULT NULL,
            estado ENUM('activo', 'pendiente_activacion', 'inactivo') DEFAULT 'pendiente_activacion',
            fecha_alta DATETIME DEFAULT CURRENT_TIMESTAMP,
            KEY (id_negocio),
            KEY (email)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    ");
} catch(Exception $e) {}

// Asegurar existencia de columnas por si la tabla fue creada previamente con esquema reducido
try { $pdo->query("SELECT pases_totales FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN pases_totales INT DEFAULT 0"); }

try { $pdo->query("SELECT fecha_vencimiento FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN fecha_vencimiento DATE DEFAULT NULL"); }

try { $pdo->query("SELECT notas FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN notas TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT cancelaciones_permitidas FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN cancelaciones_permitidas INT DEFAULT NULL"); }

try { $pdo->query("SELECT cancelaciones_restantes FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN cancelaciones_restantes INT DEFAULT NULL"); }

try { $pdo->query("SELECT id_servicio FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN id_servicio INT DEFAULT NULL"); }

try { $pdo->query("SELECT servicio FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN servicio VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT servicios_pases_json FROM clientes_negocio LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE clientes_negocio ADD COLUMN servicios_pases_json LONGTEXT DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT grupo_pase FROM servicios LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN grupo_pase VARCHAR(100) DEFAULT NULL"); } catch(Exception $ex) {} }



$action = $_GET['action'] ?? $_POST['action'] ?? '';

try {
    // ---------------------------------------------------------
    // 0. Obtener Información de Negocio por Ruta (Invitación)
    // ---------------------------------------------------------
    if ($action === 'info_negocio') {
        $ruta = strtolower(trim($_POST['ruta'] ?? $_GET['ruta'] ?? ''));

        if (empty($ruta)) {
            echo json_encode(['success' => false, 'error' => 'Ruta de negocio no especificada.']);
            exit;
        }

        $stmt = $pdo->prepare("SELECT id, nombre_fantasia, ruta FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta LIMIT 1");
        $stmt->execute(['ruta' => $ruta]);
        $negocio = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$negocio) {
            echo json_encode(['success' => false, 'error' => 'El establecimiento especificado no fue encontrado.']);
            exit;
        }

        echo json_encode([
            'success' => true,
            'negocio' => [
                'id' => $negocio['id'],
                'nombre' => $negocio['nombre_fantasia'],
                'ruta' => $negocio['ruta']
            ]
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 0b. Registrar Nuevo Alumno y Vincular a Negocio
    // ---------------------------------------------------------
    if ($action === 'register_and_link') {
        $ruta = strtolower(trim($_POST['ruta'] ?? ''));
        $nombre = trim($_POST['nombre'] ?? '');
        $email = strtolower(trim($_POST['email'] ?? ''));
        $telefono = trim($_POST['telefono'] ?? '');
        $password = trim($_POST['password'] ?? '');

        if (empty($ruta) || empty($nombre) || empty($email) || strlen($password) < 6) {
            echo json_encode(['success' => false, 'error' => 'Completa todos los campos obligatorios y ingresá una contraseña de al menos 6 caracteres.']);
            exit;
        }

        // Buscar negocio por ruta
        $stmtNeg = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta LIMIT 1");
        $stmtNeg->execute(['ruta' => $ruta]);
        $negocio = $stmtNeg->fetch(PDO::FETCH_ASSOC);

        if (!$negocio) {
            echo json_encode(['success' => false, 'error' => 'El establecimiento no existe o la URL no es válida.']);
            exit;
        }

        $id_negocio = $negocio['id'];
        $reqGrupo = trim($_POST['g'] ?? $_GET['g'] ?? '');
        $reqServRaw = $_POST['id_servicio'] ?? $_POST['s'] ?? $_GET['s'] ?? '';
        $isReqPaseLibre = ($reqGrupo === '' && (string)$reqServRaw === '0');
        $reqServId = (!$isReqPaseLibre && $reqGrupo === '' && $reqServRaw !== '') ? (int)$reqServRaw : null;

        // Obtener servicio asignado o servicio por defecto del negocio (solo si no es grupo ni pase libre)
        $targetServ = null;
        if ($reqGrupo === '' && !$isReqPaseLibre) {
            if ($reqServId) {
                $stmtS = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos, precios_paquetes_json FROM servicios WHERE id = :id_serv AND id_negocio = :id_neg LIMIT 1");
                $stmtS->execute(['id_serv' => $reqServId, 'id_neg' => $id_negocio]);
                $targetServ = $stmtS->fetch(PDO::FETCH_ASSOC);
            }
            if (!$targetServ) {
                $stmtSDef = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos, precios_paquetes_json FROM servicios WHERE id_negocio = :id_neg ORDER BY orden ASC, id ASC LIMIT 1");
                $stmtSDef->execute(['id_neg' => $id_negocio]);
                $targetServ = $stmtSDef->fetch(PDO::FETCH_ASSOC);
            }
        }

        $reqPases = !empty($_POST['p']) ? (int)$_POST['p'] : (!empty($_GET['p']) ? (int)$_GET['p'] : 0);
        $reqPkgEtq = trim($_POST['pe'] ?? $_GET['pe'] ?? '');
        $initialPases = $targetServ ? (int)$targetServ['cupos'] : 0;
        if ($reqPases > 0) {
            $initialPases = min(365, $reqPases);
        }
        $initialVenc = date('Y-m-d', strtotime('+1 month'));
        $initialEstado = $initialPases > 0 ? 'activo' : 'pendiente_activacion';

        if ($reqGrupo !== '') {
            $initialServId = 0;
            $initialServNombre = 'Grupo: ' . $reqGrupo;
            $initialServsJson = json_encode([[
                'id_servicio' => 0,
                'servicio' => $initialServNombre,
                'grupo_pase' => $reqGrupo,
                'es_pase_libre' => false,
                'etiqueta_pase' => $reqPkgEtq !== '' ? $reqPkgEtq : ($initialPases > 0 ? "{$reqGrupo} · {$initialPases} Clases" : $reqGrupo),
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE);
        } elseif ($isReqPaseLibre) {
            $initialServId = 0;
            $initialServNombre = 'Pase Libre (Todas las Clases)';
            $initialServsJson = json_encode([[
                'id_servicio' => 0,
                'servicio' => $initialServNombre,
                'grupo_pase' => '',
                'es_pase_libre' => true,
                'etiqueta_pase' => $reqPkgEtq !== '' ? $reqPkgEtq : ($initialPases > 0 ? "Pase Libre {$initialPases} Clases" : 'Pase Libre'),
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE);
        } else {
            $initialServId = $targetServ ? (int)$targetServ['id'] : null;
            $initialServNombre = $targetServ ? $targetServ['nombre_servicio'] : null;
            $initialServsJson = $initialServId ? json_encode([[
                'id_servicio' => $initialServId,
                'servicio' => $initialServNombre,
                'grupo_pase' => '',
                'es_pase_libre' => false,
                'etiqueta_pase' => $reqPkgEtq,
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE) : null;
        }

        // Verificar si ya existe un alumno con este email vinculado a ESTE negocio
        $stmtCheck = $pdo->prepare("SELECT id, password FROM clientes_negocio WHERE id_negocio = :id_negocio AND LOWER(TRIM(email)) = :email LIMIT 1");
        $stmtCheck->execute(['id_negocio' => $id_negocio, 'email' => $email]);
        $existente = $stmtCheck->fetch(PDO::FETCH_ASSOC);

        $hash = password_hash($password, PASSWORD_DEFAULT);

        if ($existente) {
            if (!empty($existente['password'])) {
                echo json_encode(['success' => false, 'error' => 'Ya tenés una cuenta registrada en este establecimiento. Seleccioná la opción "Ya tengo cuenta" para ingresar.']);
                exit;
            } else {
                // Pre-registrado previamente por el administrador del negocio sin contraseña -> actualizar clave y activar asignando pases del servicio
                $stmtUp = $pdo->prepare("
                    UPDATE clientes_negocio 
                    SET nombre_completo = :nombre, 
                        telefono = :telefono, 
                        password = :hash, 
                        id_servicio = COALESCE(id_servicio, :id_serv),
                        servicio = COALESCE(servicio, :serv),
                        pases_disponibles = IF(pases_disponibles <= 0, :pases, pases_disponibles),
                        pases_totales = IF(pases_totales <= 0, :pases, pases_totales),
                        cancelaciones_permitidas = IF(cancelaciones_permitidas IS NULL OR cancelaciones_permitidas <= 0, :pases, cancelaciones_permitidas),
                        cancelaciones_restantes = IF(cancelaciones_restantes IS NULL OR cancelaciones_restantes <= 0, :pases, cancelaciones_restantes),
                        fecha_vencimiento = COALESCE(fecha_vencimiento, :venc),
                        estado = 'activo' 
                    WHERE id = :id
                ");
                $stmtUp->execute([
                    'nombre' => $nombre, 
                    'telefono' => $telefono, 
                    'hash' => $hash, 
                    'id_serv' => $initialServId,
                    'serv' => $initialServNombre,
                    'pases' => $initialPases,
                    'venc' => $initialVenc,
                    'id' => $existente['id']
                ]);
                $cId = $existente['id'];
            }
        } else {
            // Crear nuevo registro en el negocio asignando automáticamente los pases configurados del servicio/grupo
            $stmtIns = $pdo->prepare("
                INSERT INTO clientes_negocio 
                (id_negocio, id_servicio, servicio, nombre_completo, email, telefono, password, pases_disponibles, pases_totales, fecha_vencimiento, cancelaciones_permitidas, cancelaciones_restantes, estado, servicios_pases_json) 
                VALUES 
                (:id_negocio, :id_serv, :serv, :nombre, :email, :telefono, :hash, :pases, :pases, :venc, :pases, :pases, :estado, :servs_json)
            ");
            $stmtIns->execute([
                'id_negocio' => $id_negocio,
                'id_serv' => $initialServId,
                'serv' => $initialServNombre,
                'nombre' => $nombre,
                'email' => $email,
                'telefono' => $telefono,
                'hash' => $hash,
                'pases' => $initialPases,
                'venc' => $initialVenc,
                'estado' => $initialEstado,
                'servs_json' => $initialServsJson
            ]);
            $cId = $pdo->lastInsertId();
        }

        $_SESSION['cliente_id'] = $cId;
        $_SESSION['cliente_email'] = $email;
        $_SESSION['cliente_nombre'] = $nombre;

        // Notificar al negocio que un nuevo alumno se vinculó vía link
        try {
            $stmtNotif = $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, fecha) VALUES (:id_negocio, :titulo, :mensaje, NOW())");
            $stmtNotif->execute([
                'id_negocio' => $id_negocio,
                'titulo' => '👤 Nuevo Alumno Vinculado',
                'mensaje' => "El alumno/a {$nombre} ({$email}) se ha registrado y vinculado a tu negocio por enlace." . ($initialServNombre ? " Servicio: {$initialServNombre} ({$initialPases} pases)." : "")
            ]);
        } catch (\Throwable $eNotif) {}

        echo json_encode([
            'success' => true,
            'message' => '¡Cuenta registrada y vinculada con éxito a ' . $negocio['nombre_fantasia'] . '!' . ($initialPases > 0 ? " Se asignaron {$initialPases} pases para {$initialServNombre}." : ''),
            'cliente' => [
                'id' => $cId,
                'nombre' => $nombre,
                'email' => $email
            ],
            'negocio_nombre' => $negocio['nombre_fantasia']
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 0c. Iniciar Sesión y Vincular Alumno Existente a Negocio
    // ---------------------------------------------------------
    if ($action === 'login_and_link') {
        $ruta = strtolower(trim($_POST['ruta'] ?? ''));
        $email = strtolower(trim($_POST['email'] ?? ''));
        $password = trim($_POST['password'] ?? '');
        $reqServId = !empty($_POST['id_servicio']) ? (int)$_POST['id_servicio'] : (!empty($_POST['s']) ? (int)$_POST['s'] : (!empty($_GET['s']) ? (int)$_GET['s'] : null));

        if (empty($ruta) || empty($email) || empty($password)) {
            echo json_encode(['success' => false, 'error' => 'Ingresá tu correo electrónico y contraseña.']);
            exit;
        }

        // Buscar negocio por ruta
        $stmtNeg = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta LIMIT 1");
        $stmtNeg->execute(['ruta' => $ruta]);
        $negocio = $stmtNeg->fetch(PDO::FETCH_ASSOC);

        if (!$negocio) {
            echo json_encode(['success' => false, 'error' => 'El establecimiento no fue encontrado.']);
            exit;
        }

        $id_negocio = $negocio['id'];
        $reqGrupo = trim($_POST['g'] ?? $_GET['g'] ?? '');
        $reqServRaw = $_POST['id_servicio'] ?? $_POST['s'] ?? $_GET['s'] ?? '';
        $isReqPaseLibre = ($reqGrupo === '' && (string)$reqServRaw === '0');
        $reqServId = (!$isReqPaseLibre && $reqGrupo === '' && $reqServRaw !== '') ? (int)$reqServRaw : null;

        // Obtener servicio asignado o servicio por defecto del negocio (solo si no es grupo ni pase libre)
        $targetServ = null;
        if ($reqGrupo === '' && !$isReqPaseLibre) {
            if ($reqServId) {
                $stmtS = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos, precios_paquetes_json FROM servicios WHERE id = :id_serv AND id_negocio = :id_neg LIMIT 1");
                $stmtS->execute(['id_serv' => $reqServId, 'id_neg' => $id_negocio]);
                $targetServ = $stmtS->fetch(PDO::FETCH_ASSOC);
            }
            if (!$targetServ) {
                $stmtSDef = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos, precios_paquetes_json FROM servicios WHERE id_negocio = :id_neg ORDER BY orden ASC, id ASC LIMIT 1");
                $stmtSDef->execute(['id_neg' => $id_negocio]);
                $targetServ = $stmtSDef->fetch(PDO::FETCH_ASSOC);
            }
        }

        $reqPases = !empty($_POST['p']) ? (int)$_POST['p'] : (!empty($_GET['p']) ? (int)$_GET['p'] : 0);
        $reqPkgEtq = trim($_POST['pe'] ?? $_GET['pe'] ?? '');
        $initialPases = $targetServ ? (int)$targetServ['cupos'] : 0;
        if ($reqPases > 0) {
            $initialPases = min(365, $reqPases);
        }
        $initialVenc = date('Y-m-d', strtotime('+1 month'));
        $initialEstado = $initialPases > 0 ? 'activo' : 'pendiente_activacion';

        if ($reqGrupo !== '') {
            $initialServId = 0;
            $initialServNombre = 'Grupo: ' . $reqGrupo;
            $initialServsJson = json_encode([[
                'id_servicio' => 0,
                'servicio' => $initialServNombre,
                'grupo_pase' => $reqGrupo,
                'es_pase_libre' => false,
                'etiqueta_pase' => $reqPkgEtq !== '' ? $reqPkgEtq : ($initialPases > 0 ? "{$reqGrupo} · {$initialPases} Clases" : $reqGrupo),
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE);
        } elseif ($isReqPaseLibre) {
            $initialServId = 0;
            $initialServNombre = 'Pase Libre (Todas las Clases)';
            $initialServsJson = json_encode([[
                'id_servicio' => 0,
                'servicio' => $initialServNombre,
                'grupo_pase' => '',
                'es_pase_libre' => true,
                'etiqueta_pase' => $reqPkgEtq !== '' ? $reqPkgEtq : ($initialPases > 0 ? "Pase Libre {$initialPases} Clases" : 'Pase Libre'),
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE);
        } else {
            $initialServId = $targetServ ? (int)$targetServ['id'] : null;
            $initialServNombre = $targetServ ? $targetServ['nombre_servicio'] : null;
            $initialServsJson = $initialServId ? json_encode([[
                'id_servicio' => $initialServId,
                'servicio' => $initialServNombre,
                'grupo_pase' => '',
                'es_pase_libre' => false,
                'etiqueta_pase' => $reqPkgEtq,
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'fecha_vencimiento' => $initialVenc
            ]], JSON_UNESCAPED_UNICODE) : null;
        }

        // Buscar alumno por email en cualquier negocio para validar contraseña
        $stmtClient = $pdo->prepare("SELECT id, nombre_completo, email, telefono, password FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email AND password IS NOT NULL LIMIT 1");
        $stmtClient->execute(['email' => $email]);
        $alumno = $stmtClient->fetch(PDO::FETCH_ASSOC);

        $isSessionValid = isset($_SESSION['cliente_email']) && strtolower(trim($_SESSION['cliente_email'])) === $email;

        if (!$isSessionValid && (!$alumno || empty($alumno['password']) || !password_verify($password, $alumno['password']))) {
            echo json_encode(['success' => false, 'error' => 'Contraseña incorrecta o correo no registrado.']);
            exit;
        }

        if (!$alumno && $isSessionValid) {
            $alumno = ['nombre_completo' => $_SESSION['cliente_nombre'] ?? 'Alumno', 'telefono' => '', 'password' => ''];
        }

        // Verificar si ya existe vinculación en este negocio específico
        $stmtLink = $pdo->prepare("SELECT id, nombre_completo, pases_disponibles FROM clientes_negocio WHERE id_negocio = :id_negocio AND LOWER(TRIM(email)) = :email LIMIT 1");
        $stmtLink->execute(['id_negocio' => $id_negocio, 'email' => $email]);
        $link = $stmtLink->fetch(PDO::FETCH_ASSOC);

        if (!$link) {
            // Crear la vinculación en el nuevo negocio asignando los pases del servicio/grupo
            $stmtNewLink = $pdo->prepare("
                INSERT INTO clientes_negocio 
                (id_negocio, id_servicio, servicio, nombre_completo, email, telefono, password, pases_disponibles, pases_totales, fecha_vencimiento, cancelaciones_permitidas, cancelaciones_restantes, estado, servicios_pases_json) 
                VALUES 
                (:id_negocio, :id_serv, :serv, :nombre, :email, :telefono, :hash, :pases, :pases, :venc, :pases, :pases, :estado, :servs_json)
            ");
            $stmtNewLink->execute([
                'id_negocio' => $id_negocio,
                'id_serv' => $initialServId,
                'serv' => $initialServNombre,
                'nombre' => $alumno['nombre_completo'],
                'email' => $email,
                'telefono' => $alumno['telefono'] ?? '',
                'hash' => $alumno['password'],
                'pases' => $initialPases,
                'venc' => $initialVenc,
                'estado' => $initialEstado,
                'servs_json' => $initialServsJson
            ]);
            $cId = $pdo->lastInsertId();
            $msg = '¡Te has vinculado con éxito a ' . $negocio['nombre_fantasia'] . '!' . ($initialPases > 0 ? " Se asignaron {$initialPases} pases para {$initialServNombre}." : ' El establecimiento te asignará tus cupos de clase.');
        } else {
            $cId = $link['id'];
            if ($link['pases_disponibles'] <= 0 && $initialPases > 0) {
                $stmtUpL = $pdo->prepare("
                    UPDATE clientes_negocio 
                    SET id_servicio = COALESCE(id_servicio, :id_serv),
                        servicio = COALESCE(servicio, :serv),
                        pases_disponibles = :pases,
                        pases_totales = :pases,
                        cancelaciones_permitidas = :pases,
                        cancelaciones_restantes = :pases,
                        fecha_vencimiento = COALESCE(fecha_vencimiento, :venc),
                        estado = 'activo'
                    WHERE id = :id
                ");
                $stmtUpL->execute([
                    'id_serv' => $initialServId,
                    'serv' => $initialServNombre,
                    'pases' => $initialPases,
                    'venc' => $initialVenc,
                    'id' => $link['id']
                ]);
            }
            $msg = '¡Bienvenido! Tu cuenta ya se encuentra vinculada a ' . $negocio['nombre_fantasia'] . '.';
        }

        // Notificar al negocio que el alumno se vinculó vía link
        try {
            $stmtNotif = $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, fecha) VALUES (:id_negocio, :titulo, :mensaje, NOW())");
            $stmtNotif->execute([
                'id_negocio' => $id_negocio,
                'titulo' => '👤 Alumno Vinculado por Enlace',
                'mensaje' => "El alumno/a {$alumno['nombre_completo']} ({$email}) se ha vinculado a tu negocio por enlace."
            ]);
        } catch (\Throwable $eNotif) {}

        $_SESSION['cliente_id'] = $cId;
        $_SESSION['cliente_email'] = $email;
        $_SESSION['cliente_nombre'] = $alumno['nombre_completo'];

        echo json_encode([
            'success' => true,
            'message' => $msg,
            'cliente' => [
                'id' => $cId,
                'nombre' => $alumno['nombre_completo'],
                'email' => $email
            ],
            'negocio_nombre' => $negocio['nombre_fantasia']
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 1. Verificar Email de Cliente (Detección de Pre-Registro)
    // ---------------------------------------------------------
    if ($action === 'check_email') {
        $email = strtolower(trim($_POST['email'] ?? $_GET['email'] ?? ''));

        if (empty($email)) {
            echo json_encode(['success' => false, 'error' => 'Ingresá un correo electrónico válido.']);
            exit;
        }

        // Buscar en clientes_negocio (alumnos asignados por establecimientos)
        $stmt = $pdo->prepare("SELECT id, nombre_completo, password, pases_disponibles, estado FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email ORDER BY (id_negocio > 0) DESC, id DESC LIMIT 1");
        $stmt->execute(['email' => $email]);
        $cliente = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$cliente) {
            // Verificar si tiene turnos registrados con ese email en la tabla turnos
            $stmtTurno = $pdo->prepare("SELECT cliente_nombre FROM turnos WHERE LOWER(TRIM(cliente_celular)) = :email OR LOWER(cliente_nombre) LIKE :emailLike LIMIT 1");
            $stmtTurno->execute(['email' => $email, 'emailLike' => '%' . $email . '%']);
            $turno = $stmtTurno->fetch(PDO::FETCH_ASSOC);
            
            if ($turno) {
                echo json_encode([
                    'success' => true,
                    'exists' => true,
                    'has_password' => false,
                    'nombre' => $turno['cliente_nombre']
                ]);
                exit;
            }

            echo json_encode([
                'success' => true, 
                'exists' => false,
                'message' => 'No encontramos tu correo electrónico en nuestra lista de alumnos. Por favor solicitale a tu profesor o establecimiento que te agregue a sus clases para habilitar tu acceso.'
            ]);
            exit;
        }

        echo json_encode([
            'success' => true, 
            'exists' => true,
            'has_password' => !empty($cliente['password']),
            'nombre' => $cliente['nombre_completo'],
            'pases' => (int)$cliente['pases_disponibles']
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 2. Establecer Contraseña por Primera Vez (Onboarding Cliente)
    // ---------------------------------------------------------
    if ($action === 'set_password') {
        $email = strtolower(trim($_POST['email'] ?? ''));
        $password = trim($_POST['password'] ?? '');
        $nombre = trim($_POST['nombre'] ?? '');

        if (empty($email) || strlen($password) < 6) {
            echo json_encode(['success' => false, 'error' => 'Ingresá una contraseña válida de al menos 6 caracteres.']);
            exit;
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);

        // Buscar todos los registros de este alumno en clientes_negocio para actualizar clave
        $stmtCheck = $pdo->prepare("SELECT id, id_negocio, nombre_completo, pases_disponibles, pases_totales FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email");
        $stmtCheck->execute(['email' => $email]);
        $rows = $stmtCheck->fetchAll(PDO::FETCH_ASSOC);

        if (!empty($rows)) {
            $stmtUp = $pdo->prepare("
                UPDATE clientes_negocio 
                SET password = :hash, 
                    estado = 'activo', 
                    nombre_completo = IF(:nombre != '', :nombre2, nombre_completo),
                    pases_disponibles = IF(pases_disponibles <= 0, 4, pases_disponibles),
                    pases_totales = IF(pases_totales <= 0, 4, pases_totales),
                    cancelaciones_permitidas = IF(cancelaciones_permitidas IS NULL OR cancelaciones_permitidas <= 0, 4, cancelaciones_permitidas),
                    cancelaciones_restantes = IF(cancelaciones_restantes IS NULL OR cancelaciones_restantes <= 0, 4, cancelaciones_restantes),
                    fecha_vencimiento = COALESCE(fecha_vencimiento, DATE_ADD(CURRENT_DATE, INTERVAL 1 MONTH))
                WHERE LOWER(TRIM(email)) = :email
            ");
            $stmtUp->execute([
                'hash' => $hash, 
                'nombre' => $nombre, 
                'nombre2' => $nombre, 
                'email' => $email
            ]);
            $cId = $rows[0]['id'];
            if (empty($nombre)) $nombre = $rows[0]['nombre_completo'];
        } else {
            // Resolver id_negocio desde turnos previos si existen
            $targetNegId = 0;
            try {
                $stTN = $pdo->prepare("SELECT id_negocio FROM turnos WHERE (LOWER(TRIM(cliente_celular)) = :email OR LOWER(TRIM(cliente_nombre)) = :email) AND id_negocio > 0 ORDER BY id DESC LIMIT 1");
                $stTN->execute(['email' => $email]);
                $tnRow = $stTN->fetch(PDO::FETCH_ASSOC);
                if ($tnRow && !empty($tnRow['id_negocio'])) {
                    $targetNegId = (int)$tnRow['id_negocio'];
                }
            } catch(\Throwable $e) {}

            $stmtIns = $pdo->prepare("
                INSERT INTO clientes_negocio 
                (id_negocio, nombre_completo, email, password, pases_disponibles, pases_totales, fecha_vencimiento, cancelaciones_permitidas, cancelaciones_restantes, estado) 
                VALUES 
                (:id_neg, :nombre, :email, :hash, 4, 4, DATE_ADD(CURRENT_DATE, INTERVAL 1 MONTH), 4, 4, 'activo')
            ");
            $stmtIns->execute([
                'id_neg' => $targetNegId, 
                'nombre' => !empty($nombre) ? $nombre : 'Alumno', 
                'email' => $email, 
                'hash' => $hash
            ]);
            $cId = $pdo->lastInsertId();
        }

        $_SESSION['cliente_id'] = $cId;
        $_SESSION['cliente_email'] = $email;
        $_SESSION['cliente_nombre'] = $nombre;

        echo json_encode([
            'success' => true, 
            'message' => 'Contraseña configurada con éxito.',
            'cliente' => [
                'id' => $cId,
                'nombre' => $nombre,
                'email' => $email
            ]
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 3. Login de Cliente
    // ---------------------------------------------------------
    if ($action === 'login') {
        $email = strtolower(trim($_POST['email'] ?? ''));
        $password = trim($_POST['password'] ?? '');

        if (empty($email) || empty($password)) {
            echo json_encode(['success' => false, 'error' => 'Ingresá email y contraseña.']);
            exit;
        }

        $stmt = $pdo->prepare("SELECT id, nombre_completo, email, password, pases_disponibles FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email LIMIT 1");
        $stmt->execute(['email' => $email]);
        $cliente = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$cliente || empty($cliente['password']) || !password_verify($password, $cliente['password'])) {
            echo json_encode(['success' => false, 'error' => 'Contraseña incorrecta o correo no registrado.']);
            exit;
        }

        $_SESSION['cliente_id'] = $cliente['id'];
        $_SESSION['cliente_email'] = $cliente['email'];
        $_SESSION['cliente_nombre'] = $cliente['nombre_completo'];

        echo json_encode([
            'success' => true, 
            'cliente' => [
                'id' => $cliente['id'],
                'nombre' => $cliente['nombre_completo'],
                'email' => $cliente['email'],
                'pases' => (int)$cliente['pases_disponibles']
            ]
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // Rutina de Depuración Mensual (Cuentas inactivas por > 6 meses)
    // ---------------------------------------------------------
    try {
        $pdo->exec("
            DELETE FROM clientes_negocio 
            WHERE fecha_alta < DATE_SUB(NOW(), INTERVAL 6 MONTH)
              AND email NOT IN (
                  SELECT DISTINCT cliente_celular FROM turnos WHERE cliente_celular IS NOT NULL AND fecha >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
              )
        ");
    } catch(Exception $exPurge) {}

    // ---------------------------------------------------------
    // 4. Mis Clases y Reservas (Discriminadas por Negocio)
    // ---------------------------------------------------------
    if ($action === 'mis_clases') {
        $email = strtolower(trim($_GET['email'] ?? $_POST['email'] ?? $_SESSION['cliente_email'] ?? ''));

        if (empty($email)) {
            echo json_encode(['success' => false, 'error' => 'No autorizado.']);
            exit;
        }

        // 1. Obtener la información de los negocios donde el alumno tiene pases o está registrado
        $stmtNegocios = $pdo->prepare("
            SELECT cn.id_negocio, cn.id_servicio, cn.servicio AS servicio_nombre, cn.servicios_pases_json, n.nombre_fantasia AS negocio_nombre, n.ruta AS negocio_ruta, n.estado_pago, 
                   cn.pases_disponibles, COALESCE(cn.pases_totales, cn.pases_disponibles) AS pases_totales, 
                   cn.fecha_vencimiento, cn.cancelaciones_permitidas, cn.cancelaciones_restantes, cn.telefono, cn.nombre_completo,
                   COALESCE(s.icono, 'event_available') AS servicio_icono, COALESCE(s.color, '#FC8712') AS servicio_color
            FROM clientes_negocio cn
            JOIN negocios n ON cn.id_negocio = n.id
            LEFT JOIN servicios s ON cn.id_servicio = s.id
            WHERE LOWER(TRIM(cn.email)) = :email AND cn.id_negocio > 0
            ORDER BY cn.id_negocio ASC
        ");
        $stmtNegocios->execute(['email' => $email]);
        $negociosAsociados = $stmtNegocios->fetchAll(PDO::FETCH_ASSOC);

        // Si aún no tiene negocios asociados pero tiene turnos registrados con este email
        if (empty($negociosAsociados)) {
            $stmtTurnoNegs = $pdo->prepare("
                SELECT DISTINCT t.id_negocio, n.nombre_fantasia AS negocio_nombre, n.ruta AS negocio_ruta, n.estado_pago
                FROM turnos t
                JOIN negocios n ON t.id_negocio = n.id
                WHERE (LOWER(TRIM(t.cliente_celular)) = :email OR LOWER(TRIM(t.cliente_nombre)) = :email_nom OR t.cliente_celular LIKE :email_like OR t.cliente_nombre LIKE :email_like_nom)
                  AND t.id_negocio > 0
            ");
            $stmtTurnoNegs->execute(['email' => $email, 'email_nom' => $email, 'email_like' => '%' . $email . '%', 'email_like_nom' => '%' . $email . '%']);
            $foundTurnoNegs = $stmtTurnoNegs->fetchAll(PDO::FETCH_ASSOC);
            foreach ($foundTurnoNegs as $ftn) {
                $negociosAsociados[] = [
                    'id_negocio' => $ftn['id_negocio'],
                    'id_servicio' => null,
                    'servicio_nombre' => null,
                    'negocio_nombre' => $ftn['negocio_nombre'],
                    'negocio_ruta' => $ftn['negocio_ruta'],
                    'estado_pago' => $ftn['estado_pago'],
                    'pases_disponibles' => 4,
                    'pases_totales' => 4,
                    'fecha_vencimiento' => date('Y-m-d', strtotime('+1 month')),
                    'cancelaciones_permitidas' => 4,
                    'cancelaciones_restantes' => 4,
                    'telefono' => '',
                    'nombre_completo' => 'Alumno'
                ];
            }
        }

        foreach ($negociosAsociados as &$neg) {
            $pTotales = max(1, (int)$neg['pases_totales']);
            $maxCanc = isset($neg['cancelaciones_permitidas']) && $neg['cancelaciones_permitidas'] !== null ? (int)$neg['cancelaciones_permitidas'] : $pTotales;

            // Las cancelaciones disponibles son independientes de los pases restantes:
            // aunque el alumno haya reservado todos sus cupos (pases_disponibles = 0),
            // conserva sus cancelaciones restantes para poder darse de baja y recuperar el pase.
            $restCanc = isset($neg['cancelaciones_restantes']) && $neg['cancelaciones_restantes'] !== null ? max(0, (int)$neg['cancelaciones_restantes']) : $maxCanc;
            $restCanc = min($restCanc, $maxCanc);

            $neg['cancelaciones_max'] = $maxCanc;
            $neg['cancelaciones_restantes'] = $restCanc;

            // Decodificar servicios_pases_json para exponer desglose de servicios
            $neg['servicios_pases'] = [];
            if (!empty($neg['servicios_pases_json'])) {
                try {
                    $parsedS = json_decode($neg['servicios_pases_json'], true);
                    if (is_array($parsedS)) {
                        $neg['servicios_pases'] = $parsedS;
                    }
                } catch (Exception $eJson) {}
            }
        }
        unset($neg);

        // Obtener perfil del cliente
        $stmtPerfil = $pdo->prepare("SELECT nombre_completo, email, telefono FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email AND nombre_completo IS NOT NULL AND nombre_completo != '' ORDER BY (id_negocio > 0) DESC, id DESC LIMIT 1");
        $stmtPerfil->execute(['email' => $email]);
        $perfil = $stmtPerfil->fetch(PDO::FETCH_ASSOC);

        if (!$perfil || empty($perfil['nombre_completo']) || $perfil['nombre_completo'] === 'Alumno') {
            $stmtNameTurno = $pdo->prepare("SELECT cliente_nombre FROM turnos WHERE (LOWER(TRIM(cliente_celular)) = :email OR LOWER(cliente_nombre) LIKE :emailLike) AND cliente_nombre IS NOT NULL AND cliente_nombre != '' AND cliente_nombre != 'Alumno' ORDER BY id DESC LIMIT 1");
            $stmtNameTurno->execute(['email' => $email, 'emailLike' => '%' . $email . '%']);
            $nRow = $stmtNameTurno->fetch(PDO::FETCH_ASSOC);
            if ($nRow && !empty($nRow['cliente_nombre'])) {
                $perfil = ['nombre_completo' => $nRow['cliente_nombre'], 'email' => $email, 'telefono' => ''];
            }
        }

        // Construir condiciones WHERE para turnos
        $phonesToMatch = [];
        $namesToMatch = [];
        foreach ($negociosAsociados as $na) {
            if (!empty($na['telefono'])) $phonesToMatch[] = trim($na['telefono']);
            if (!empty($na['nombre_completo']) && strtolower(trim($na['nombre_completo'])) !== 'alumno') $namesToMatch[] = strtolower(trim($na['nombre_completo']));
        }
        if ($perfil && !empty($perfil['telefono'])) $phonesToMatch[] = trim($perfil['telefono']);
        if ($perfil && !empty($perfil['nombre_completo']) && strtolower(trim($perfil['nombre_completo'])) !== 'alumno') $namesToMatch[] = strtolower(trim($perfil['nombre_completo']));

        $phonesToMatch = array_unique(array_filter($phonesToMatch));
        $namesToMatch = array_unique(array_filter($namesToMatch));

        $linkedBizIds = array_values(array_unique(array_filter(array_map(function($na) {
            return (int)($na['id_negocio'] ?? 0);
        }, $negociosAsociados))));

        $whereConds = [
            "LOWER(TRIM(t.cliente_celular)) = :email",
            "LOWER(TRIM(t.cliente_nombre)) = :email_direct"
        ];
        $params = [
            'email' => $email,
            'email_direct' => $email
        ];

        $scopedMatchConds = [];
        if (!empty($linkedBizIds)) {
            foreach (array_values($phonesToMatch) as $idx => $phone) {
                $key = 'phone_' . $idx;
                $cleanPhone = preg_replace('/[^0-9]/', '', $phone);
                $scopedMatchConds[] = "t.cliente_celular = :" . $key;
                $params[$key] = $phone;
                if (!empty($cleanPhone) && strlen($cleanPhone) >= 6) {
                    $kClean = 'phone_c_' . $idx;
                    $scopedMatchConds[] = "t.cliente_celular LIKE :" . $kClean;
                    $params[$kClean] = '%' . $cleanPhone . '%';
                }
            }

            foreach (array_values($namesToMatch) as $idx => $name) {
                $key = 'name_' . $idx;
                $scopedMatchConds[] = "LOWER(TRIM(t.cliente_nombre)) = :" . $key;
                $params[$key] = $name;
            }

            if (!empty($scopedMatchConds)) {
                $bizIdListSql = implode(',', $linkedBizIds);
                $whereConds[] = "(t.id_negocio IN ({$bizIdListSql}) AND (" . implode(" OR ", $scopedMatchConds) . "))";
            }
        }

        $whereClause = "WHERE (" . implode(" OR ", $whereConds) . ")";

        // Consultar turnos de manera segura y limpia (sin joins con conflictos de collation)
        $rawTurnos = [];
        try {
            $stmt = $pdo->prepare("
                SELECT t.id, t.id_negocio, t.id_servicio, COALESCE(n.nombre_fantasia, 'Establecimiento') AS negocio, COALESCE(n.ruta, '') AS negocio_ruta, 
                       t.servicio, t.profesional, t.fecha, t.hora, t.estado,
                       COALESCE(s.icono, '') AS icono, s.imagen1 AS servicio_imagen
                FROM turnos t
                LEFT JOIN negocios n ON t.id_negocio = n.id
                LEFT JOIN servicios s ON t.id_servicio = s.id
                {$whereClause}
                ORDER BY t.fecha DESC, t.hora DESC
            ");
            $stmt->execute($params);
            $rawTurnos = $stmt->fetchAll(PDO::FETCH_ASSOC);
        } catch (\Throwable $eTurnos) {
            error_log("Error en query de turnos mis_clases: " . $eTurnos->getMessage());
            try {
                $stmtSimple = $pdo->prepare("
                    SELECT id, id_negocio, id_servicio, servicio, profesional, fecha, hora, estado
                    FROM turnos t
                    {$whereClause}
                    ORDER BY fecha DESC, hora DESC
                ");
                $stmtSimple->execute($params);
                $rawTurnos = $stmtSimple->fetchAll(PDO::FETCH_ASSOC);
            } catch (\Throwable $eSimple) {
                error_log("Error en fallback simple de mis_clases: " . $eSimple->getMessage());
            }
        }

        // Cache de negocios y servicios para enriquecer datos en PHP
        $mapNegs = [];
        try {
            $stmtAllNegs = $pdo->query("SELECT id, nombre_fantasia, ruta FROM negocios");
            if ($stmtAllNegs) {
                while ($nr = $stmtAllNegs->fetch(PDO::FETCH_ASSOC)) {
                    $mapNegs[$nr['id']] = $nr;
                }
            }
        } catch (\Throwable $eN) {}

        $mapServs = [];
        try {
            $stmtAllServs = $pdo->query("SELECT id, id_negocio, nombre_servicio, COALESCE(icono, '') AS icono, imagen1 AS servicio_imagen FROM servicios");
            if ($stmtAllServs) {
                while ($sr = $stmtAllServs->fetch(PDO::FETCH_ASSOC)) {
                    $mapServs[$sr['id']] = $sr;
                }
            }
        } catch (\Throwable $eS) {}

        $clases = [];
        foreach ($rawTurnos as $rc) {
            $nData = $mapNegs[$rc['id_negocio']] ?? null;
            $cNegocio = !empty($rc['negocio']) && $rc['negocio'] !== 'Establecimiento' ? $rc['negocio'] : ($nData ? $nData['nombre_fantasia'] : 'Establecimiento');
            $cRuta = !empty($rc['negocio_ruta']) ? $rc['negocio_ruta'] : ($nData ? $nData['ruta'] : '');

            // Buscar datos de pase del negocio si existen
            $matchingNeg = null;
            foreach ($negociosAsociados as $na) {
                if ($na['id_negocio'] == $rc['id_negocio']) {
                    $matchingNeg = $na;
                    break;
                }
            }

            $icon = $rc['icono'] ?? '';
            $img = $rc['servicio_imagen'] ?? null;
            if (empty($icon) && empty($img) && !empty($rc['id_servicio']) && isset($mapServs[$rc['id_servicio']])) {
                $icon = $mapServs[$rc['id_servicio']]['icono'];
                $img = $mapServs[$rc['id_servicio']]['servicio_imagen'];
            }

            $pTotales = $matchingNeg ? max(1, (int)$matchingNeg['pases_totales']) : 4;
            $cancMax = $matchingNeg && isset($matchingNeg['cancelaciones_max']) ? (int)$matchingNeg['cancelaciones_max'] : $pTotales;
            $cancRest = $matchingNeg && isset($matchingNeg['cancelaciones_restantes']) ? (int)$matchingNeg['cancelaciones_restantes'] : $cancMax;

            $clases[] = [
                'id' => (int)$rc['id'],
                'id_negocio' => (int)$rc['id_negocio'],
                'id_servicio' => $rc['id_servicio'] ? (int)$rc['id_servicio'] : null,
                'negocio' => $cNegocio,
                'negocio_ruta' => $cRuta,
                'servicio' => $rc['servicio'],
                'profesional' => $rc['profesional'],
                'fecha' => $rc['fecha'],
                'hora' => $rc['hora'],
                'estado' => $rc['estado'],
                'fecha_vencimiento' => $matchingNeg ? $matchingNeg['fecha_vencimiento'] : null,
                'cancelaciones_restantes' => $cancRest,
                'cancelaciones_permitidas' => $cancMax,
                'cancelaciones_max' => $cancMax,
                'pases_totales' => $pTotales,
                'icono' => $icon,
                'servicio_imagen' => $img
            ];
        }

        echo json_encode([
            'success' => true, 
            'data' => $clases,
            'negocios' => $negociosAsociados,
            'perfil' => $perfil ?: ['nombre_completo' => 'Alumno', 'email' => $email, 'telefono' => '']
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 5. Actualizar Perfil del Alumno
    // ---------------------------------------------------------
    if ($action === 'update_profile') {
        $email = strtolower(trim($_SESSION['cliente_email'] ?? $_POST['email'] ?? ''));
        $nombre = trim($_POST['nombre'] ?? '');
        $telefono = trim($_POST['telefono'] ?? '');
        $password = trim($_POST['password'] ?? '');

        if (empty($email)) {
            echo json_encode(['success' => false, 'error' => 'Sesión expirada. Por favor iniciá sesión nuevamente.']);
            exit;
        }

        if (!empty($nombre)) {
            $stmtUp = $pdo->prepare("UPDATE clientes_negocio SET nombre_completo = :nombre, telefono = :telefono WHERE LOWER(TRIM(email)) = :email");
            $stmtUp->execute(['nombre' => $nombre, 'telefono' => $telefono, 'email' => $email]);
            $_SESSION['cliente_nombre'] = $nombre;
        }

        if (!empty($password)) {
            if (strlen($password) < 6) {
                echo json_encode(['success' => false, 'error' => 'La contraseña debe tener al menos 6 caracteres.']);
                exit;
            }
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $stmtPass = $pdo->prepare("UPDATE clientes_negocio SET password = :hash WHERE LOWER(TRIM(email)) = :email");
            $stmtPass->execute(['hash' => $hash, 'email' => $email]);
        }

        echo json_encode(['success' => true, 'message' => 'Perfil actualizado correctamente.']);
        exit;
    }

    // ---------------------------------------------------------
    // 6. Cancelar Reserva de Clase (Devolviendo pase si le quedan cancelaciones)
    // ---------------------------------------------------------
    if ($action === 'cancelar_turno') {
        $email = strtolower(trim($_POST['email'] ?? $_GET['email'] ?? $_SESSION['cliente_email'] ?? ''));
        $turnoId = (int)($_POST['id'] ?? $_GET['id'] ?? 0);

        if (empty($email) || !$turnoId) {
            echo json_encode(['success' => false, 'error' => 'Datos insuficientes para cancelar la reserva.']);
            exit;
        }

        $stmtCheck = $pdo->prepare("SELECT id, id_negocio, id_servicio, servicio, profesional, estado, fecha, hora, cliente_nombre, cliente_celular FROM turnos WHERE id = :id AND (LOWER(TRIM(cliente_celular)) = :email OR LOWER(cliente_nombre) LIKE :emailLike OR LOWER(TRIM(cliente_nombre)) = :emailExact)");
        $stmtCheck->execute(['id' => $turnoId, 'email' => $email, 'emailLike' => '%' . $email . '%', 'emailExact' => $email]);
        $turno = $stmtCheck->fetch(PDO::FETCH_ASSOC);

        if (!$turno) {
            echo json_encode(['success' => false, 'error' => 'Reserva no encontrada o no pertenece a tu cuenta.']);
            exit;
        }

        if ($turno['estado'] === 'cancelado') {
            echo json_encode(['success' => false, 'error' => 'Esta clase ya se encuentra cancelada.']);
            exit;
        }

        // Validar que la clase no haya iniciado aún
        date_default_timezone_set('America/Argentina/Buenos_Aires');
        $fechaClean = str_replace('/', '-', trim($turno['fecha'] ?? ''));
        if (preg_match('/^(\d{1,2})-(\d{1,2})-(\d{4})$/', $fechaClean, $matches)) {
            $fechaClean = $matches[3] . '-' . sprintf('%02d', $matches[2]) . '-' . sprintf('%02d', $matches[1]);
        }
        $classStartTimestamp = strtotime($fechaClean . ' ' . trim($turno['hora'] ?? ''));
        if ($classStartTimestamp !== false && $classStartTimestamp <= time()) {
            echo json_encode(['success' => false, 'error' => 'No podés cancelar una reserva para una clase que ya inició o transcurrió.']);
            exit;
        }

        // Obtener el registro del cliente en este establecimiento para controlar el límite de cancelaciones
        $stmtClient = $pdo->prepare("SELECT id, nombre_completo, pases_totales, pases_disponibles, cancelaciones_permitidas, cancelaciones_restantes, servicios_pases_json FROM clientes_negocio WHERE id_negocio = :id_negocio AND LOWER(TRIM(email)) = :email LIMIT 1");
        $stmtClient->execute(['id_negocio' => $turno['id_negocio'], 'email' => $email]);
        $cn = $stmtClient->fetch(PDO::FETCH_ASSOC);

        $nuevasRestantes = 0;
        $maxCanc = 4;

        if ($cn) {
            $pTotales = max(1, (int)($cn['pases_totales'] ?? 4));
            $maxCanc = isset($cn['cancelaciones_permitidas']) && $cn['cancelaciones_permitidas'] !== null ? (int)$cn['cancelaciones_permitidas'] : $pTotales;
            $restCanc = isset($cn['cancelaciones_restantes']) && $cn['cancelaciones_restantes'] !== null ? (int)$cn['cancelaciones_restantes'] : $maxCanc;

            if ($restCanc <= 0) {
                echo json_encode([
                    'success' => false, 
                    'error' => "Has alcanzado el límite máximo de cancelaciones (" . $maxCanc . ") de tu pase actual en este establecimiento. No podés realizar más devoluciones en este ciclo."
                ]);
                exit;
            }

            $nuevasRestantes = max(0, $restCanc - 1);
            $updatedServiciosJson = $cn['servicios_pases_json'] ?? null;
            if (!empty($updatedServiciosJson)) {
                $sList = json_decode($updatedServiciosJson, true);
                if (is_array($sList) && count($sList) > 0) {
                    $tIdServ = (int)($turno['id_servicio'] ?? 0);
                    $tServName = strtolower(trim($turno['servicio'] ?? ''));
                    $matchedIdx = -1;
                    foreach ($sList as $idx => $sItem) {
                        if ($tIdServ > 0 && (int)($sItem['id_servicio'] ?? 0) === $tIdServ) {
                            $matchedIdx = $idx;
                            break;
                        }
                        if ($tServName !== '' && strtolower(trim($sItem['servicio'] ?? '')) === $tServName) {
                            $matchedIdx = $idx;
                            break;
                        }
                    }
                    if ($matchedIdx === -1) $matchedIdx = 0;
                    $sList[$matchedIdx]['pases_disponibles'] = ((int)($sList[$matchedIdx]['pases_disponibles'] ?? 0)) + 1;
                    $nuevoTotDisp = 0;
                    foreach ($sList as $sItem) {
                        $nuevoTotDisp += (int)($sItem['pases_disponibles'] ?? 0);
                    }
                    $pdo->prepare("UPDATE clientes_negocio SET pases_disponibles = ?, cancelaciones_restantes = ?, servicios_pases_json = ? WHERE id = ?")
                        ->execute([$nuevoTotDisp, $nuevasRestantes, json_encode($sList, JSON_UNESCAPED_UNICODE), $cn['id']]);
                } else {
                    $pdo->prepare("UPDATE clientes_negocio SET pases_disponibles = pases_disponibles + 1, cancelaciones_restantes = ? WHERE id = ?")
                        ->execute([$nuevasRestantes, $cn['id']]);
                }
            } else {
                $pdo->prepare("UPDATE clientes_negocio SET pases_disponibles = pases_disponibles + 1, cancelaciones_restantes = ? WHERE id = ?")
                    ->execute([$nuevasRestantes, $cn['id']]);
            }
        } else {
            $pdo->prepare("UPDATE clientes_negocio SET pases_disponibles = pases_disponibles + 1 WHERE id_negocio = ? AND LOWER(TRIM(email)) = ?")->execute([$turno['id_negocio'], $email]);
        }

        $pdo->prepare("UPDATE turnos SET estado = 'cancelado' WHERE id = ?")->execute([$turnoId]);

        // Avisar por mail y campanita a alumnos en lista de espera para este turno
        try {
            require_once __DIR__ . '/helpers/cupo_waitlist_helper.php';
            notificarCupoLiberado($pdo, $turno['id_negocio'], $turno['id_servicio'] ?? 0, $turno['servicio'] ?? '', $fechaClean, substr($turno['hora'], 0, 5));
        } catch (\Throwable $eWait) {
            error_log("Error notificando lista de espera al cancelar: " . $eWait->getMessage());
        }

        // Notificar al negocio de la cancelación
        try {
            try {
                $pdo->query("SELECT id FROM notificaciones LIMIT 1");
            } catch (\Throwable $e) {
                $pdo->exec("CREATE TABLE notificaciones (id INT AUTO_INCREMENT PRIMARY KEY, id_negocio INT NULL, titulo VARCHAR(255), mensaje TEXT, fecha DATETIME DEFAULT CURRENT_TIMESTAMP, leida TINYINT DEFAULT 0)");
            }

            $nombreAlumno = $_SESSION['cliente_nombre'] ?? ($cn['nombre_completo'] ?? ($turno['cliente_nombre'] ?? 'Un alumno'));
            $fechaFmt = date('d/m/Y', strtotime($turno['fecha']));
            $horaFmt = substr($turno['hora'], 0, 5);
            $servNom = $turno['servicio'] ?? 'Clase';

            $stmtNotif = $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, fecha) VALUES (:id_negocio, :titulo, :mensaje, NOW())");
            $stmtNotif->execute([
                'id_negocio' => $turno['id_negocio'],
                'titulo' => '🚫 Reserva Cancelada',
                'mensaje' => "El alumno/a {$nombreAlumno} ({$email}) canceló su reserva para la clase de {$servNom} del {$fechaFmt} a las {$horaFmt} hs. Se ha liberado el cupo y devuelto el pase."
            ]);
        } catch (\Throwable $eNotif) {
            error_log("Error guardando notificacion de cancelacion: " . $eNotif->getMessage());
        }

        echo json_encode([
            'success' => true, 
            'message' => 'Reserva cancelada correctamente. Se devolvió 1 pase a tu cuenta. Te quedan ' . $nuevasRestantes . ' cancelaciones disponibles en tu pase actual.'
        ]);
        exit;
    }

    // ---------------------------------------------------------
    // 7. Reservar Clase con Pase (1-Click Booking Alumno)
    // ---------------------------------------------------------
    if ($action === 'reservar_con_pase') {
        $email = strtolower(trim($_POST['email'] ?? $_GET['email'] ?? $_SESSION['cliente_email'] ?? ''));
        $id_negocio = (int)($_POST['id_negocio'] ?? 0);
        $negocio_ruta = trim($_POST['negocio_ruta'] ?? '');
        $fecha = trim($_POST['fecha'] ?? '');
        $hora = trim($_POST['hora'] ?? '');
        $servicio = trim($_POST['servicio'] ?? '');
        $profesional = trim($_POST['profesional'] ?? 'Instructor');
        $id_servicio = (int)($_POST['id_servicio'] ?? 0);

        // Si id_negocio vino 0 o inválido, intentar resolverlo mediante negocio_ruta
        if ($id_negocio <= 0 && !empty($negocio_ruta)) {
            $stmtNeg = $pdo->prepare("SELECT id FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta LIMIT 1");
            $stmtNeg->execute(['ruta' => strtolower($negocio_ruta)]);
            $foundNeg = $stmtNeg->fetch(PDO::FETCH_ASSOC);
            if ($foundNeg) {
                $id_negocio = (int)$foundNeg['id'];
            }
        }

        // Si aún no se resolvió id_negocio pero conocemos el id_servicio
        if ($id_negocio <= 0 && $id_servicio > 0) {
            $stmtSrv = $pdo->prepare("SELECT id_negocio FROM servicios WHERE id = :id LIMIT 1");
            $stmtSrv->execute(['id' => $id_servicio]);
            $foundSrv = $stmtSrv->fetch(PDO::FETCH_ASSOC);
            if ($foundSrv && !empty($foundSrv['id_negocio'])) {
                $id_negocio = (int)$foundSrv['id_negocio'];
            }
        }

        if (empty($email) || !$id_negocio || empty($fecha) || empty($hora) || empty($servicio)) {
            echo json_encode(['success' => false, 'error' => 'Por favor selecciona fecha, hora y servicio válidos.']);
            exit;
        }

        // 0. Validar que la clase no sea para un horario que ya transcurrió
        date_default_timezone_set('America/Argentina/Buenos_Aires');
        try { $pdo->query("SELECT anticipacion_cupos_min FROM configuracion_web LIMIT 1"); } catch (Throwable $eCol) { try { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN anticipacion_cupos_min INT DEFAULT 0"); } catch (Throwable $eCol2) {} }
        $minCuposAdv = 0;
        try {
            $stmtAdv = $pdo->prepare("SELECT anticipacion_cupos_min FROM configuracion_web WHERE id_negocio = :id LIMIT 1");
            $stmtAdv->execute(['id' => $id_negocio]);
            $minCuposAdv = max(0, (int)$stmtAdv->fetchColumn());
        } catch (Throwable $eAdv) {}

        $horaShort = substr(trim($hora), 0, 5);
        $classTimestamp = strtotime(substr($fecha, 0, 10) . ' ' . $horaShort . ':00');
        $classEndMinuteTs = strtotime(substr($fecha, 0, 10) . ' ' . $horaShort . ':59');
        if ($classTimestamp !== false) {
            if ($minCuposAdv > 0) {
                if ($classTimestamp < (time() + ($minCuposAdv * 60))) {
                    $hAdv = intdiv($minCuposAdv, 60);
                    $mAdv = $minCuposAdv % 60;
                    $advLabel = ($hAdv > 0 && $mAdv > 0) ? "{$hAdv} h {$mAdv} min" : ($hAdv > 0 ? "{$hAdv} hs" : "{$mAdv} min");
                    echo json_encode(['success' => false, 'error' => "Esta clase requiere reservar con al menos {$advLabel} de anticipación."]);
                    exit;
                }
            } else if ($classEndMinuteTs !== false && time() > $classEndMinuteTs) {
                echo json_encode(['success' => false, 'error' => 'No podés reservar una clase cuyo horario ya transcurrió.']);
                exit;
            }
        }

        // 1. Verificar si el alumno ya está inscripto en esta misma clase, fecha y hora
        $stmtCheckDup = $pdo->prepare("SELECT id FROM turnos WHERE id_negocio = :id_negocio AND (LOWER(TRIM(cliente_celular)) = :email OR LOWER(TRIM(cliente_nombre)) = :email) AND fecha = :fecha AND hora LIKE :hora AND (id_servicio = :id_servicio OR servicio = :servicio) AND estado != 'cancelado' LIMIT 1");
        $stmtCheckDup->execute([
            'id_negocio' => $id_negocio,
            'email' => $email,
            'fecha' => $fecha,
            'hora' => substr($hora, 0, 5) . '%',
            'id_servicio' => $id_servicio ?: 0,
            'servicio' => $servicio
        ]);
        if ($stmtCheckDup->fetch()) {
            echo json_encode(['success' => false, 'error' => 'Ya te encontrás inscripto/a en esta clase para este día y horario.']);
            exit;
        }

        // 1b. Verificar si el alumno ya tiene OTRA clase reservada en este mismo horario
        $stmtCheckConflict = $pdo->prepare("SELECT id, servicio FROM turnos WHERE id_negocio = :id_negocio AND (LOWER(TRIM(cliente_celular)) = :email OR LOWER(TRIM(cliente_nombre)) = :email) AND fecha = :fecha AND hora LIKE :hora AND estado NOT IN ('cancelado', 'rechazado') LIMIT 1");
        $stmtCheckConflict->execute([
            'id_negocio' => $id_negocio,
            'email' => $email,
            'fecha' => $fecha,
            'hora' => substr($hora, 0, 5) . '%'
        ]);
        $conflictTurno = $stmtCheckConflict->fetch(PDO::FETCH_ASSOC);
        if ($conflictTurno) {
            $prevServ = $conflictTurno['servicio'] ?: 'otra clase';
            echo json_encode([
                'success' => false, 
                'error' => "Ya tenés una clase reservada en este mismo horario ({$prevServ} a las " . substr($hora, 0, 5) . " hs). Para agendarte en esta clase, primero debés cancelar tu reserva anterior en la pestaña Mis Clases."
            ]);
            exit;
        }

        // 1c. Respetar la configuración del negocio si no permite turnos simultáneos
        $stmtSim = $pdo->prepare("SELECT turnos_simultaneos, modo_reservas FROM configuracion_web WHERE id_negocio = :id LIMIT 1");
        $stmtSim->execute(['id' => $id_negocio]);
        $confWeb = $stmtSim->fetch(PDO::FETCH_ASSOC);
        $permiteSimultaneos = ($confWeb && (($confWeb['turnos_simultaneos'] ?? 'no') === 'si' || ($confWeb['modo_reservas'] ?? '') === 'cupos_alumnos'));

        if (!$permiteSimultaneos) {
            // Si el negocio no admite simultáneos, solo puede haber 1 turno a esa hora en todo el negocio
            $stmtCheckOther = $pdo->prepare("SELECT id FROM turnos WHERE id_negocio = :id AND fecha = :fecha AND hora LIKE :hora AND estado IN ('confirmado', 'pendiente', 'bloqueado') LIMIT 1");
            $stmtCheckOther->execute([
                'id' => $id_negocio,
                'fecha' => $fecha,
                'hora' => substr($hora, 0, 5) . '%'
            ]);
            if ($stmtCheckOther->fetch()) {
                echo json_encode(['success' => false, 'error' => 'Este horario ya se encuentra ocupado por otro turno en este establecimiento.']);
                exit;
            }
        } else {
            // Si el negocio SÍ permite simultáneos, validar cupo específico de este servicio
            $stmtCheckCupo = $pdo->prepare("SELECT COUNT(*) FROM turnos WHERE id_negocio = :id AND fecha = :fecha AND hora LIKE :hora AND (id_servicio = :id_s OR servicio = :serv) AND estado IN ('confirmado', 'pendiente', 'bloqueado')");
            $stmtCheckCupo->execute([
                'id' => $id_negocio,
                'fecha' => $fecha,
                'hora' => substr($hora, 0, 5) . '%',
                'id_s' => $id_servicio ?: 0,
                'serv' => $servicio
            ]);
            $currentEnrolled = (int)$stmtCheckCupo->fetchColumn();

            $cupoMax = 1;
            if ($id_servicio > 0) {
                $stmtSrv = $pdo->prepare("SELECT COALESCE(cupo_maximo, capacidad, 1) FROM servicios WHERE id = :id LIMIT 1");
                $stmtSrv->execute(['id' => $id_servicio]);
                $cupoMax = (int)$stmtSrv->fetchColumn() ?: 1;
            }

            if ($currentEnrolled >= $cupoMax) {
                echo json_encode(['success' => false, 'error' => 'No quedan cupos disponibles en esta clase para el horario seleccionado.']);
                exit;
            }
        }

        // 2. Verificar si el cliente tiene pases disponibles en este negocio (o cuenta de cliente de negocio)
        $stmtClient = $pdo->prepare("SELECT id, nombre_completo, pases_disponibles, pases_totales, id_negocio, id_servicio, servicio, telefono, password, servicios_pases_json FROM clientes_negocio WHERE (id_negocio = :id_negocio OR id_negocio = 0) AND LOWER(TRIM(email)) = :email ORDER BY (id_negocio = :id_negocio_order) DESC, id DESC LIMIT 1");
        $stmtClient->execute([
            'id_negocio' => $id_negocio,
            'email' => $email,
            'id_negocio_order' => $id_negocio
        ]);
        $clientData = $stmtClient->fetch(PDO::FETCH_ASSOC);

        // Si no existe vinculación previa, buscar si el alumno tiene cuenta en el sistema para auto-vincularlo asignando pases
        if (!$clientData) {
            $stmtAny = $pdo->prepare("SELECT id, nombre_completo, password, telefono FROM clientes_negocio WHERE LOWER(TRIM(email)) = :email AND password IS NOT NULL LIMIT 1");
            $stmtAny->execute(['email' => $email]);
            $existingUser = $stmtAny->fetch(PDO::FETCH_ASSOC);

            // Obtener servicio asignado o servicio por defecto del negocio
            $targetServ = null;
            if ($id_servicio > 0) {
                $stmtS = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos FROM servicios WHERE id = :id_serv AND id_negocio = :id_neg LIMIT 1");
                $stmtS->execute(['id_serv' => $id_servicio, 'id_neg' => $id_negocio]);
                $targetServ = $stmtS->fetch(PDO::FETCH_ASSOC);
            }
            if (!$targetServ) {
                $stmtSDef = $pdo->prepare("SELECT id, nombre_servicio, COALESCE(cupo_maximo, capacidad, 1) AS cupos FROM servicios WHERE id_negocio = :id_neg ORDER BY orden ASC, id ASC LIMIT 1");
                $stmtSDef->execute(['id_neg' => $id_negocio]);
                $targetServ = $stmtSDef->fetch(PDO::FETCH_ASSOC);
            }

            $initialPases = $targetServ ? (int)$targetServ['cupos'] : 4;
            $initialServId = $targetServ ? (int)$targetServ['id'] : $id_servicio;
            $initialServNombre = $targetServ ? $targetServ['nombre_servicio'] : $servicio;
            $initialVenc = date('Y-m-d', strtotime('+1 month'));

            $nombreCliente = $_SESSION['cliente_nombre'] ?? ($existingUser ? $existingUser['nombre_completo'] : 'Alumno');
            $telCliente = $existingUser ? ($existingUser['telefono'] ?? '') : '';
            $passCliente = $existingUser ? $existingUser['password'] : null;

            $initialServList = [
                [
                    'id_servicio' => $initialServId,
                    'servicio' => $initialServNombre,
                    'etiqueta_pase' => "Pase {$initialPases} Clases",
                    'pases_disponibles' => $initialPases,
                    'pases_totales' => $initialPases,
                    'fecha_vencimiento' => $initialVenc
                ]
            ];

            $stmtInsLink = $pdo->prepare("
                INSERT INTO clientes_negocio 
                (id_negocio, id_servicio, servicio, nombre_completo, email, telefono, password, pases_disponibles, pases_totales, fecha_vencimiento, cancelaciones_permitidas, cancelaciones_restantes, estado, servicios_pases_json) 
                VALUES 
                (:id_negocio, :id_serv, :serv, :nombre, :email, :telefono, :pass, :pases, :pases, :venc, :pases, :pases, 'activo', :serv_json)
            ");
            $stmtInsLink->execute([
                'id_negocio' => $id_negocio,
                'id_serv' => $initialServId,
                'serv' => $initialServNombre,
                'nombre' => $nombreCliente,
                'email' => $email,
                'telefono' => $telCliente,
                'pass' => $passCliente,
                'pases' => $initialPases,
                'venc' => $initialVenc,
                'serv_json' => json_encode($initialServList, JSON_UNESCAPED_UNICODE)
            ]);
            $clientData = [
                'id' => $pdo->lastInsertId(),
                'nombre_completo' => $nombreCliente,
                'pases_disponibles' => $initialPases,
                'pases_totales' => $initialPases,
                'id_negocio' => $id_negocio,
                'id_servicio' => $initialServId,
                'servicio' => $initialServNombre,
                'servicios_pases_json' => json_encode($initialServList, JSON_UNESCAPED_UNICODE)
            ];
        }

        $pasesDisponibles = (int)($clientData['pases_disponibles'] ?? 0);
        if ($pasesDisponibles <= 0) {
            echo json_encode(['success' => false, 'error' => 'No tenés pases disponibles en este establecimiento para agendarte. Por favor contactá al negocio para renovar tu pase.']);
            exit;
        }

        $nombreCliente = $_SESSION['cliente_nombre'] ?? $clientData['nombre_completo'] ?? 'Alumno';

        // Descontar pase del servicio correspondiente si existe servicios_pases_json
        $serviciosJson = $clientData['servicios_pases_json'] ?? null;
        $serviciosList = $serviciosJson ? json_decode($serviciosJson, true) : null;

        if (is_array($serviciosList) && count($serviciosList) > 0) {
            // Determinar si la clase/servicio destino habilitó Pase Libre o pertenece a un Grupo de Pases Compartidos
            $servicioAceptaPaseLibre = false;
            $targetGrupoPase = '';
            try {
                if ($id_servicio > 0) {
                    $stmtPkgTarget = $pdo->prepare("SELECT precios_paquetes_json, COALESCE(grupo_pase, '') AS grupo_pase FROM servicios WHERE id = :sid AND id_negocio = :nid LIMIT 1");
                    $stmtPkgTarget->execute(['sid' => $id_servicio, 'nid' => $id_negocio]);
                } else {
                    $stmtPkgTarget = $pdo->prepare("SELECT precios_paquetes_json, COALESCE(grupo_pase, '') AS grupo_pase FROM servicios WHERE LOWER(TRIM(nombre_servicio)) = LOWER(TRIM(:snom)) AND id_negocio = :nid LIMIT 1");
                    $stmtPkgTarget->execute(['snom' => $servicio, 'nid' => $id_negocio]);
                }
                $targetSvcRow = $stmtPkgTarget->fetch(PDO::FETCH_ASSOC);
                if ($targetSvcRow) {
                    $targetGrupoPase = trim((string)($targetSvcRow['grupo_pase'] ?? ''));
                    $rawTargetPkgs = $targetSvcRow['precios_paquetes_json'] ?? null;
                    $targetPkgs = $rawTargetPkgs ? json_decode($rawTargetPkgs, true) : [];
                    if (is_array($targetPkgs)) {
                        foreach ($targetPkgs as $tp) {
                            if (!empty($tp['es_pase_libre'])) {
                                $servicioAceptaPaseLibre = true;
                                break;
                            }
                        }
                    }
                }
            } catch (Throwable $ePkgT) {}

            $targetIndex = 0;
            $foundMatch = false;

            // 1. Priorizar pase exclusivo/específico para este servicio con créditos disponibles
            if ($id_servicio > 0) {
                foreach ($serviciosList as $idx => $sItem) {
                    $itemGrupo = trim((string)($sItem['grupo_pase'] ?? ''));
                    $isItemLibre = !empty($sItem['es_pase_libre'])
                        || ($itemGrupo === '' && isset($sItem['id_servicio']) && (int)$sItem['id_servicio'] === 0)
                        || stripos((string)($sItem['servicio'] ?? ''), 'pase libre') !== false;
                    if ($itemGrupo === '' && !$isItemLibre && (int)($sItem['id_servicio'] ?? 0) === (int)$id_servicio && (int)($sItem['pases_disponibles'] ?? 0) > 0) {
                        $targetIndex = $idx;
                        $foundMatch = true;
                        break;
                    }
                }
            }

            if (!$foundMatch && !empty($servicio)) {
                $servLower = strtolower(trim($servicio));
                foreach ($serviciosList as $idx => $sItem) {
                    $itemGrupo = trim((string)($sItem['grupo_pase'] ?? ''));
                    $isItemLibre = !empty($sItem['es_pase_libre'])
                        || ($itemGrupo === '' && isset($sItem['id_servicio']) && (int)$sItem['id_servicio'] === 0)
                        || stripos((string)($sItem['servicio'] ?? ''), 'pase libre') !== false;
                    if ($itemGrupo === '' && !$isItemLibre && strtolower(trim($sItem['servicio'] ?? '')) === $servLower && (int)($sItem['pases_disponibles'] ?? 0) > 0) {
                        $targetIndex = $idx;
                        $foundMatch = true;
                        break;
                    }
                }
            }

            // 2. Si el servicio pertenece a un Grupo de Pases Compartidos, buscar un pase de ese mismo grupo
            if (!$foundMatch && $targetGrupoPase !== '') {
                $targetGrupoLower = mb_strtolower($targetGrupoPase, 'UTF-8');
                foreach ($serviciosList as $idx => $sItem) {
                    $itemGrupo = trim((string)($sItem['grupo_pase'] ?? ''));
                    if ($itemGrupo !== '' && mb_strtolower($itemGrupo, 'UTF-8') === $targetGrupoLower && (int)($sItem['pases_disponibles'] ?? 0) > 0) {
                        $targetIndex = $idx;
                        $foundMatch = true;
                        break;
                    }
                }
            }

            // 3. Si no tiene pase exclusivo ni de grupo activo, buscar un Pase Libre SOLO si esta clase también admite Pase Libre
            $tienePaseLibreDisponible = false;
            if (!$foundMatch) {
                foreach ($serviciosList as $idx => $sItem) {
                    $itemGrupo = trim((string)($sItem['grupo_pase'] ?? ''));
                    if ($itemGrupo !== '') continue;
                    $isLibre = !empty($sItem['es_pase_libre'])
                        || (isset($sItem['id_servicio']) && (int)$sItem['id_servicio'] === 0)
                        || stripos((string)($sItem['servicio'] ?? ''), 'pase libre') !== false;
                    if ($isLibre && (int)($sItem['pases_disponibles'] ?? 0) > 0) {
                        $tienePaseLibreDisponible = true;
                        if ($servicioAceptaPaseLibre) {
                            $targetIndex = $idx;
                            $foundMatch = true;
                        }
                        break;
                    }
                }
            }

            if (!$foundMatch) {
                if ($tienePaseLibreDisponible && !$servicioAceptaPaseLibre) {
                    echo json_encode(['success' => false, 'error' => "La clase {$servicio} utiliza pases exclusivos y no admite Pase Libre. El Pase Libre aplica únicamente a actividades que también tengan habilitada la opción de Pase Libre."]);
                    exit;
                }
                $otrosConPases = [];
                foreach ($serviciosList as $sItem) {
                    if ((int)($sItem['pases_disponibles'] ?? 0) > 0 && !empty($sItem['servicio'])) {
                        $otrosConPases[] = $sItem['servicio'];
                    }
                }
                if (count($otrosConPases) > 0) {
                    $listaOtros = implode(', ', array_unique($otrosConPases));
                    echo json_encode(['success' => false, 'error' => "Tu pase actual es exclusivo para {$listaOtros}. Para anotarte en {$servicio} necesitás un pase específico para esta clase."]);
                } else {
                    echo json_encode(['success' => false, 'error' => "No tenés pases disponibles para {$servicio}."]);
                }
                exit;
            }

            $curDisp = (int)($serviciosList[$targetIndex]['pases_disponibles'] ?? 0);
            if ($curDisp <= 0) {
                $servNameLabel = $serviciosList[$targetIndex]['servicio'] ?? 'este servicio';
                echo json_encode(['success' => false, 'error' => "No tenés pases disponibles para {$servNameLabel}."]);
                exit;
            }

            $serviciosList[$targetIndex]['pases_disponibles'] = max(0, $curDisp - 1);

            $nuevoTotalDisponibles = 0;
            foreach ($serviciosList as $sItem) {
                $nuevoTotalDisponibles += (int)($sItem['pases_disponibles'] ?? 0);
            }

            $pdo->prepare("
                UPDATE clientes_negocio 
                SET pases_disponibles = :disp,
                    servicios_pases_json = :json,
                    id_negocio = :id_neg,
                    estado = 'activo'
                WHERE id = :id
            ")->execute([
                'disp' => $nuevoTotalDisponibles,
                'json' => json_encode($serviciosList, JSON_UNESCAPED_UNICODE),
                'id_neg' => $id_negocio,
                'id' => $clientData['id']
            ]);
        } else {
            // Descontar 1 pase tradicional
            $pdo->prepare("
                UPDATE clientes_negocio 
                SET pases_disponibles = GREATEST(0, pases_disponibles - 1),
                    id_negocio = :id_neg,
                    id_servicio = COALESCE(id_servicio, :id_serv),
                    servicio = COALESCE(servicio, :serv),
                    cancelaciones_permitidas = COALESCE(cancelaciones_permitidas, pases_totales, 4),
                    cancelaciones_restantes = COALESCE(cancelaciones_restantes, pases_totales, 4),
                    fecha_vencimiento = COALESCE(fecha_vencimiento, DATE_ADD(CURRENT_DATE, INTERVAL 1 MONTH)),
                    estado = 'activo'
                WHERE id = :id
            ")->execute([
                'id_neg' => $id_negocio,
                'id_serv' => $id_servicio ?: null,
                'serv' => $servicio ?: null,
                'id' => $clientData['id']
            ]);
        }

        // 3. Insertar reserva en la tabla turnos
        $stmtIns = $pdo->prepare("INSERT INTO turnos (id_negocio, cliente_nombre, cliente_celular, fecha, hora, servicio, profesional, id_servicio, metodo_pago, estado) VALUES (:id_negocio, :nombre, :email, :fecha, :hora, :servicio, :profesional, :id_servicio, 'Pase de Alumno', 'confirmado')");
        $stmtIns->execute([
            'id_negocio' => $id_negocio,
            'nombre' => $nombreCliente,
            'email' => $email,
            'fecha' => $fecha,
            'hora' => $hora,
            'servicio' => $servicio,
            'profesional' => $profesional,
            'id_servicio' => $id_servicio ?: null
        ]);

        // 4. Crear notificación en la campanita para el negocio
        try {
            try {
                $pdo->query("SELECT id FROM notificaciones LIMIT 1");
            } catch (\Throwable $e) {
                $pdo->exec("CREATE TABLE notificaciones (id INT AUTO_INCREMENT PRIMARY KEY, id_negocio INT NULL, titulo VARCHAR(255), mensaje TEXT, fecha DATETIME DEFAULT CURRENT_TIMESTAMP, leida TINYINT DEFAULT 0)");
            }

            $fechaFmt = date('d/m/Y', strtotime($fecha));
            $horaFmt = substr($hora, 0, 5);
            $stmtNotif = $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, fecha) VALUES (:id_negocio, :titulo, :mensaje, NOW())");
            $stmtNotif->execute([
                'id_negocio' => $id_negocio,
                'titulo' => '🎒 Nueva Inscripción a Clase',
                'mensaje' => "El alumno/a {$nombreCliente} ({$email}) se inscribió a la clase de {$servicio} ({$profesional}) para el día {$fechaFmt} a las {$horaFmt} hs."
            ]);
        } catch (\Throwable $eNotif) {
            error_log("Error guardando notificacion de negocio: " . $eNotif->getMessage());
        }

        echo json_encode(['success' => true, 'message' => '¡Inscripción confirmada con éxito! Tu clase ha sido agendada.']);
        exit;
    }

    // ---------------------------------------------------------
    // 8. Lista de Espera / Alertas de Cupos Liberados
    // ---------------------------------------------------------
    if ($action === 'suscribir_lista_espera') {
        require_once __DIR__ . '/helpers/cupo_waitlist_helper.php';
        ensureCupoWaitlistTables($pdo);

        $email = strtolower(trim($_POST['email'] ?? $_SESSION['cliente_email'] ?? ''));
        $id_negocio = (int)($_POST['id_negocio'] ?? 0);
        $id_servicio = (int)($_POST['id_servicio'] ?? 0);
        $servicio = trim($_POST['servicio'] ?? '');
        $fecha = trim($_POST['fecha'] ?? '');
        $hora = substr(trim($_POST['hora'] ?? ''), 0, 5);
        $nombre = trim($_POST['nombre'] ?? $_SESSION['cliente_nombre'] ?? '');

        if (empty($email) || !$id_negocio || empty($servicio) || empty($fecha) || empty($hora)) {
            echo json_encode(['success' => false, 'error' => 'Faltan datos para activar el aviso de cupo.']);
            exit;
        }

        // Evitar duplicados activos
        $stmtChk = $pdo->prepare("SELECT id, notificado FROM cupos_lista_espera WHERE id_negocio = :id_neg AND fecha = :fecha AND LEFT(hora, 5) = :hora AND LOWER(TRIM(email)) = :email AND ((:id_serv > 0 AND id_servicio = :id_serv2) OR LOWER(TRIM(servicio)) = LOWER(TRIM(:serv))) LIMIT 1");
        $stmtChk->execute([
            'id_neg' => $id_negocio,
            'fecha' => $fecha,
            'hora' => $hora,
            'email' => $email,
            'id_serv' => $id_servicio,
            'id_serv2' => $id_servicio,
            'serv' => $servicio
        ]);
        $ex = $stmtChk->fetch(PDO::FETCH_ASSOC);
        if ($ex) {
            if ((int)$ex['notificado'] === 1) {
                $pdo->prepare("UPDATE cupos_lista_espera SET notificado = 0, created_at = NOW() WHERE id = ?")->execute([$ex['id']]);
            }
        } else {
            $pdo->prepare("INSERT INTO cupos_lista_espera (id_negocio, id_servicio, servicio, fecha, hora, email, nombre, notificado) VALUES (?, ?, ?, ?, ?, ?, ?, 0)")
                ->execute([$id_negocio, $id_servicio, $servicio, $fecha, $hora, $email, $nombre]);
        }

        echo json_encode(['success' => true, 'subscribed' => true, 'message' => '¡Listo! Te avisaremos por mail y en tu campanita si se libera un cupo.']);
        exit;
    }

    if ($action === 'desuscribir_lista_espera') {
        require_once __DIR__ . '/helpers/cupo_waitlist_helper.php';
        ensureCupoWaitlistTables($pdo);

        $email = strtolower(trim($_POST['email'] ?? $_SESSION['cliente_email'] ?? ''));
        $id_negocio = (int)($_POST['id_negocio'] ?? 0);
        $id_servicio = (int)($_POST['id_servicio'] ?? 0);
        $servicio = trim($_POST['servicio'] ?? '');
        $fecha = trim($_POST['fecha'] ?? '');
        $hora = substr(trim($_POST['hora'] ?? ''), 0, 5);

        if (empty($email) || !$id_negocio || empty($fecha) || empty($hora)) {
            echo json_encode(['success' => false, 'error' => 'Datos insuficientes.']);
            exit;
        }

        $pdo->prepare("DELETE FROM cupos_lista_espera WHERE id_negocio = :id_neg AND fecha = :fecha AND LEFT(hora, 5) = :hora AND LOWER(TRIM(email)) = :email AND ((:id_serv > 0 AND id_servicio = :id_serv2) OR LOWER(TRIM(servicio)) = LOWER(TRIM(:serv)))")
            ->execute([
                'id_neg' => $id_negocio,
                'fecha' => $fecha,
                'hora' => $hora,
                'email' => $email,
                'id_serv' => $id_servicio,
                'id_serv2' => $id_servicio,
                'serv' => $servicio
            ]);

        echo json_encode(['success' => true, 'subscribed' => false, 'message' => 'Aviso cancelado.']);
        exit;
    }

    if ($action === 'mis_alertas_cupos') {
        require_once __DIR__ . '/helpers/cupo_waitlist_helper.php';
        ensureCupoWaitlistTables($pdo);

        $email = strtolower(trim($_GET['email'] ?? $_POST['email'] ?? $_SESSION['cliente_email'] ?? ''));
        if (empty($email)) {
            echo json_encode(['success' => false, 'waitlist' => [], 'notifications' => [], 'unread_count' => 0]);
            exit;
        }

        $stmtW = $pdo->prepare("SELECT id_negocio, id_servicio, servicio, fecha, LEFT(hora, 5) AS hora FROM cupos_lista_espera WHERE LOWER(TRIM(email)) = :email AND notificado = 0");
        $stmtW->execute(['email' => $email]);
        $waitlist = $stmtW->fetchAll(PDO::FETCH_ASSOC);

        $stmtN = $pdo->prepare("SELECT id, id_negocio, negocio_ruta, negocio_nombre, id_servicio, servicio, fecha, LEFT(hora, 5) AS hora, titulo, mensaje, leida, created_at FROM notificaciones_alumnos WHERE LOWER(TRIM(email)) = :email ORDER BY id DESC LIMIT 20");
        $stmtN->execute(['email' => $email]);
        $notifications = $stmtN->fetchAll(PDO::FETCH_ASSOC);

        $unread = 0;
        foreach ($notifications as $n) {
            if ((int)$n['leida'] === 0) $unread++;
        }

        echo json_encode([
            'success' => true,
            'waitlist' => $waitlist,
            'notifications' => $notifications,
            'unread_count' => $unread
        ]);
        exit;
    }

    if ($action === 'marcar_notif_leida') {
        require_once __DIR__ . '/helpers/cupo_waitlist_helper.php';
        ensureCupoWaitlistTables($pdo);

        $email = strtolower(trim($_POST['email'] ?? $_SESSION['cliente_email'] ?? ''));
        $id = trim($_POST['id'] ?? 'all');
        if (empty($email)) {
            echo json_encode(['success' => false]);
            exit;
        }

        if ($id === 'all' || $id === '') {
            $pdo->prepare("UPDATE notificaciones_alumnos SET leida = 1 WHERE LOWER(TRIM(email)) = ?")->execute([$email]);
        } else {
            $pdo->prepare("UPDATE notificaciones_alumnos SET leida = 1 WHERE id = ? AND LOWER(TRIM(email)) = ?")->execute([(int)$id, $email]);
        }
        echo json_encode(['success' => true]);
        exit;
    }

    echo json_encode(['success' => false, 'error' => 'Acción no válida.']);

} catch (PDOException $e) {
    echo json_encode(['success' => false, 'error' => 'Error en el servidor: ' . $e->getMessage()]);
}
?>
