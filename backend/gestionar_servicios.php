<?php
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/conexion.php';

// =========================================================================
// Asegurar que las nuevas columnas existan dinámicamente (una sola vez por versión)
// =========================================================================
$_servMigFlag = sys_get_temp_dir() . '/agendatina_mig_serv_' . (int)@filemtime(__FILE__) . '.flag';
if (!file_exists($_servMigFlag)) {
try { $pdo->query("SELECT descripcion FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN descripcion TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT imagen1 FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN imagen1 VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT imagen2 FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN imagen2 VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT imagen3 FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN imagen3 VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT profesional FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN profesional VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT precio_sena FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN precio_sena DECIMAL(10, 2) DEFAULT 0"); }

try { $pdo->query("SELECT capacidad FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN capacidad INT DEFAULT 1"); }

try { $pdo->query("SELECT cupo_maximo FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN cupo_maximo INT DEFAULT 1"); }

try { $pdo->query("SELECT foto_profesional FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN foto_profesional VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT email_profesional FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN email_profesional VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT token_seguridad FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN token_seguridad VARCHAR(255) DEFAULT 'AgendatinaSec_2024'"); }

try { $pdo->query("SELECT orden FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN orden INT DEFAULT 0"); }

try { $pdo->query("SELECT precios_paquetes_json FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN precios_paquetes_json TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT tipo_servicio FROM servicios LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN tipo_servicio VARCHAR(30) DEFAULT 'calendario'"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT icono FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN icono VARCHAR(255) DEFAULT 'local_florist'"); }

try { $pdo->query("SELECT color FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN color VARCHAR(30) DEFAULT '#d11149'"); }

try { $pdo->query("SELECT horarios_especificos_json FROM servicios LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN horarios_especificos_json LONGTEXT DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT grupo_pase FROM servicios LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE servicios ADD COLUMN grupo_pase VARCHAR(100) DEFAULT NULL"); } catch(Exception $ex) {} }
@file_put_contents($_servMigFlag, '1');
}


$method = $_SERVER['REQUEST_METHOD'];
$deletePayload = [];
$isDeleteRequest = ($method === 'DELETE');
if ($method === 'POST') {
    $ctCheck = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
    if (strpos($ctCheck, 'application/json') !== false) {
        $rawPostJson = file_get_contents('php://input');
        $parsedPostJson = json_decode($rawPostJson, true);
        if (is_array($parsedPostJson) && ($parsedPostJson['action'] ?? '') === 'delete') {
            $isDeleteRequest = true;
            $deletePayload = $parsedPostJson;
        }
    } elseif (($_POST['action'] ?? '') === 'delete') {
        $isDeleteRequest = true;
        $deletePayload = $_POST;
    }
}

// =========================================================================
// OBTENER SERVICIOS (MÉTODO GET)
// =========================================================================
if ($method === 'GET') {
    // Liberar la sesión para permitir peticiones concurrentes
    session_write_close();

    try {
        $id_negocio = null;

        // 1. Extraer el ID del negocio usando la ruta enviada en la URL (?n=tu-negocio)
        if (!empty($_GET['n'])) {
            $ruta = trim($_GET['n']);
            $stmtNegocio = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :ruta LIMIT 1");
            $stmtNegocio->execute(['ruta' => $ruta]);
            $negocio = $stmtNegocio->fetch(PDO::FETCH_ASSOC);
            
            if ($negocio) {
                $id_negocio = $negocio['id'];
            }
        } 
        // 2. Si no se encontró por 'n' o no se envió 'n', usar la sesión activa si existe
        if (!$id_negocio && isset($_SESSION['id_negocio'])) {
            $id_negocio = $_SESSION['id_negocio'];
        }

        // 3. Si no logramos identificar el negocio, devolvemos vacío
        if (!$id_negocio) {
            echo json_encode([]);
            exit;
        }

        // 4. Obtener solo los servicios que pertenecen a ese negocio
        $destino = isset($_GET['destino']) ? trim($_GET['destino']) : '';
        $querySql = "SELECT id, id_negocio, nombre_servicio AS nombre, descripcion, duracion_minutos AS duracion, precio, precio_sena, capacidad, COALESCE(cupo_maximo, capacidad, 1) AS cupo_maximo, profesional, email_profesional, foto_profesional, imagen1, imagen2, imagen3, icono, COALESCE(color, '#d11149') AS color, precios_paquetes_json, horarios_especificos_json, COALESCE(tipo_servicio, 'calendario') AS tipo_servicio, COALESCE(grupo_pase, '') AS grupo_pase FROM servicios WHERE id_negocio = :id_negocio";
        
        if ($destino === 'calendario') {
            $querySql .= " AND (tipo_servicio IS NULL OR tipo_servicio = 'calendario' OR tipo_servicio = '')";
        } elseif ($destino === 'alumnos') {
            $querySql .= " AND tipo_servicio = 'alumnos'";
        }
        $querySql .= " ORDER BY orden ASC, id DESC";

        $stmt = $pdo->prepare($querySql);
        $stmt->execute(['id_negocio' => $id_negocio]);
        $servicios = $stmt->fetchAll(PDO::FETCH_ASSOC);

        // Obtener ruta del negocio y token para armar los enlaces de agenda de cada profesional
        $stmtNeg = $pdo->prepare("SELECT ruta, token_seguridad FROM negocios WHERE id = :id LIMIT 1");
        $stmtNeg->execute(['id' => $id_negocio]);
        $negData = $stmtNeg->fetch(PDO::FETCH_ASSOC);
        
        $ruta_negocio = $negData ? $negData['ruta'] : '';
        $secret = !empty($negData['token_seguridad']) ? $negData['token_seguridad'] : 'AgendatinaSec_2024'; // Clave secreta para firmar los enlaces
        
        // Obtener el nombre del dueño del negocio y los integrantes activos del equipo
        $stmtOwner = $pdo->prepare("SELECT u.nombre_completo FROM usuarios u JOIN personal_negocio pn ON u.id = pn.id_usuario WHERE pn.id_negocio = :id AND pn.rol_en_local = 'admin' LIMIT 1");
        $stmtOwner->execute(['id' => $id_negocio]);
        $ownerName = $stmtOwner->fetchColumn();

        $stmtTeamNames = $pdo->prepare("SELECT u.nombre_completo FROM usuarios u JOIN personal_negocio pn ON u.id = pn.id_usuario WHERE pn.id_negocio = :id");
        $stmtTeamNames->execute(['id' => $id_negocio]);
        $activeTeamNames = array_values(array_filter(array_map('trim', $stmtTeamNames->fetchAll(PDO::FETCH_COLUMN) ?: [])));

        $ctxSvc = ['is_prof' => false, 'nombre_completo' => ''];
        if (isset($_SESSION['id_negocio']) && (int)$_SESSION['id_negocio'] === (int)$id_negocio && isset($_SESSION['user_id']) && !isset($_GET['n'])) {
            require_once __DIR__ . '/helpers/permisos_helper.php';
            $ctxSvc = sincronizarPermisosSesion($pdo, $id_negocio, $_SESSION['user_id']);
        }
        
        // Cargar fotos de profesionales configuradas en la web (profesionales_json) para heredarlas automáticamente en los servicios vinculados
        $webProfPhotosMap = [];
        try {
            $stmtProfsWeb = $pdo->prepare("SELECT profesionales_json FROM configuracion_web WHERE id_negocio = :id LIMIT 1");
            $stmtProfsWeb->execute(['id' => $id_negocio]);
            $profsWebJson = $stmtProfsWeb->fetchColumn();
            if ($profsWebJson) {
                $parsedProfsWeb = json_decode($profsWebJson, true);
                if (is_array($parsedProfsWeb)) {
                    foreach ($parsedProfsWeb as $pw) {
                        $pwName = mb_strtolower(trim((string)($pw['nombre'] ?? '')), 'UTF-8');
                        $pwFoto = trim((string)($pw['foto'] ?? ''));
                        if ($pwName !== '' && $pwFoto !== '') {
                            $webProfPhotosMap[$pwName] = $pwFoto;
                        }
                    }
                }
            }
        } catch (Exception $ePw) {}

        foreach ($servicios as &$serv) {
            $profActual = trim((string)($serv['profesional'] ?? ''));
            if (empty($serv['foto_profesional']) && $profActual !== '' && !empty($webProfPhotosMap)) {
                $profLow = mb_strtolower($profActual, 'UTF-8');
                if (isset($webProfPhotosMap[$profLow])) {
                    $serv['foto_profesional'] = $webProfPhotosMap[$profLow];
                } else {
                    foreach ($webProfPhotosMap as $kName => $kFoto) {
                        if ($kName !== '' && (strpos($kName, $profLow) === 0 || strpos($profLow, $kName) === 0)) {
                            $serv['foto_profesional'] = $kFoto;
                            break;
                        }
                    }
                }
            }
            if (empty($profActual)) {
                $serv['profesional'] = $ownerName ?: 'Cualquiera (Sin preferencia)';
            } elseif (!empty($activeTeamNames) && strcasecmp($profActual, 'Cualquiera (Sin preferencia)') !== 0 && strcasecmp($profActual, 'Cualquiera') !== 0) {
                $pLow = mb_strtolower($profActual, 'UTF-8');
                $matchedTeamName = null;
                foreach ($activeTeamNames as $tn) {
                    $tnLow = mb_strtolower($tn, 'UTF-8');
                    if ($tnLow === $pLow || (strpos($pLow, ' ') === false && strpos($tnLow, $pLow . ' ') === 0)) {
                        $matchedTeamName = $tn;
                        break;
                    }
                }
                if ($matchedTeamName !== null) {
                    $serv['profesional'] = $matchedTeamName;
                } else {
                    $serv['profesional'] = 'Cualquiera (Sin preferencia)';
                    try {
                        $pdo->prepare("UPDATE servicios SET profesional = 'Cualquiera (Sin preferencia)' WHERE id = ? AND id_negocio = ?")
                            ->execute([$serv['id'], $id_negocio]);
                    } catch (Throwable $eCleanSvcProf) {}
                }
            }
            if (empty($serv['icono'])) { $serv['icono'] = 'local_florist'; }
            $serv['enlace_agenda'] = "";
            $serv['es_mio'] = (!$ctxSvc['is_prof'] || strcasecmp(trim($serv['profesional']), trim($ctxSvc['nombre_completo'])) === 0);
        }

        echo json_encode($servicios);

    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Error al obtener servicios: ' . $e->getMessage()]);
    }
    exit;
}

// =========================================================================
// CREAR O ACTUALIZAR SERVICIO (MÉTODO POST)
// =========================================================================
if ($method === 'POST' && !$isDeleteRequest) {
    if (!isset($_SESSION['id_negocio'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'No autorizado.']);
        exit;
    }

    // Sincronizar permisos reales en vivo y validar acceso
    require_once __DIR__ . '/helpers/permisos_helper.php';
    $ctxSvcPost = sincronizarPermisosSesion($pdo, $_SESSION['id_negocio'], $_SESSION['user_id'] ?? null);
    $isProfPost = !empty($ctxSvcPost['is_prof']);

    if ($isProfPost) {
        $perms = $ctxSvcPost['permisos'] ?? [];
        $hasServPerm = !empty($perms['servicios']) || !empty($perms['perm_servicios']);
        if (!$hasServPerm) {
            echo json_encode(['success' => false, 'error' => 'Acceso denegado. No tienes permisos para administrar o crear servicios en este negocio. Contacta al Administrador.']);
            exit;
        }
    }

    $contentType = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
    if (strpos($contentType, 'application/json') !== false) {
        $data = json_decode(file_get_contents('php://input'), true);
    } else {
        $data = $_POST;
    }

    $id_negocio = $_SESSION['id_negocio'];
    
    if (isset($data['action']) && $data['action'] === 'reorder') {
        if (isset($data['order']) && is_array($data['order'])) {
            foreach ($data['order'] as $index => $id_srv) {
                $stmt = $pdo->prepare("UPDATE servicios SET orden = :orden WHERE id = :id AND id_negocio = :id_negocio");
                $stmt->execute(['orden' => $index, 'id' => $id_srv, 'id_negocio' => $id_negocio]);
            }
        }
        echo json_encode(['success' => true]);
        exit;
    }

    // Asegurarse de tomar el ID, venga por JSON o por Formulario Multipart
    $id = !empty($_POST['id']) ? $_POST['id'] : (!empty($data['id']) ? $data['id'] : null);
    $nombre = $data['nombre'] ?? '';
    $duracion = $data['duracion'] ?? 0;
    $precioRaw = $data['precio'] ?? $_POST['precio'] ?? 0;
    if ($precioRaw === '' || $precioRaw === '-' || !is_numeric($precioRaw)) {
        $precio = 0;
    } else {
        $precio = max(0, (float)$precioRaw);
    }
    $precio_sena = !empty($data['precio_sena']) && is_numeric($data['precio_sena']) ? (float)$data['precio_sena'] : 0;
    $tipo_servicio = !empty($data['tipo_servicio']) ? trim($data['tipo_servicio']) : (!empty($_POST['tipo_servicio']) ? trim($_POST['tipo_servicio']) : 'calendario');
    if ($tipo_servicio !== 'alumnos') {
        $tipo_servicio = 'calendario';
    }

    $capacidad = isset($data['capacidad']) ? (int)$data['capacidad'] : (isset($data['cupo_maximo']) ? (int)$data['cupo_maximo'] : 1);
    if ($tipo_servicio === 'calendario') {
        $capacidad = 1;
        $cupo_maximo = 1;
    } else {
        $capacidad = max(1, $capacidad);
        $cupo_maximo = $capacidad;
    }
    $descripcion = $data['descripcion'] ?? '';
    $profesional = $isProfPost && !empty($ctxSvcPost['nombre_completo'])
        ? trim($ctxSvcPost['nombre_completo'])
        : ($data['profesional'] ?? '');
    $email_profesional = $data['email_profesional'] ?? '';
    $foto_profesional = $data['foto_profesional'] ?? '';
    $imagen1 = $data['imagen1'] ?? $_POST['imagen1'] ?? '';
    $imagen2 = $data['imagen2'] ?? $_POST['imagen2'] ?? '';
    $imagen3 = $data['imagen3'] ?? $_POST['imagen3'] ?? '';
    $icono = $data['icono'] ?? $_POST['icono'] ?? 'local_florist';
    $color = !empty($data['color']) ? trim($data['color']) : (!empty($_POST['color']) ? trim($_POST['color']) : '#d11149');
    $precios_paquetes_json = $data['precios_paquetes_json'] ?? $_POST['precios_paquetes_json'] ?? '[]';

    // Validar que precios_paquetes_json sea JSON válido
    if (is_array($precios_paquetes_json)) {
        $precios_paquetes_json = json_encode($precios_paquetes_json, JSON_UNESCAPED_UNICODE);
    } elseif (empty($precios_paquetes_json) || json_decode($precios_paquetes_json) === null) {
        $precios_paquetes_json = '[]';
    }

    $pkgsArray = json_decode($precios_paquetes_json, true);
    $tienePases = is_array($pkgsArray) && count($pkgsArray) > 0;

    // Grupo de Pases Compartidos (ej: "Grupo ROSA", "Pepe", etc.)
    $grupo_pase_raw = trim((string)($data['grupo_pase'] ?? $_POST['grupo_pase'] ?? ''));
    $grupo_pase = $grupo_pase_raw !== '' ? mb_substr($grupo_pase_raw, 0, 100, 'UTF-8') : null;

    // Normalizar horarios_especificos_json (null si usa horario general del negocio)
    $horarios_especificos_raw = $data['horarios_especificos_json'] ?? $_POST['horarios_especificos_json'] ?? null;
    $horarios_especificos_json = null;
    if (!empty($horarios_especificos_raw)) {
        $parsedSpec = is_array($horarios_especificos_raw) ? $horarios_especificos_raw : json_decode($horarios_especificos_raw, true);
        if (is_array($parsedSpec) && count($parsedSpec) > 0) {
            $normSpec = [];
            $hasActiveDay = false;
            foreach ($parsedSpec as $dayKey => $dayInfo) {
                $k = (string)$dayKey;
                if (!in_array($k, ['0','1','2','3','4','5','6'], true) || !is_array($dayInfo)) continue;
                $activo = !empty($dayInfo['activo']);
                $cleanTramos = [];
                if ($activo && !empty($dayInfo['tramos']) && is_array($dayInfo['tramos'])) {
                    foreach ($dayInfo['tramos'] as $tr) {
                        $ini = isset($tr['inicio']) ? trim((string)$tr['inicio']) : '';
                        $fin = isset($tr['fin']) ? trim((string)$tr['fin']) : '';
                        if (preg_match('/^\d{2}:\d{2}$/', $ini) && preg_match('/^\d{2}:\d{2}$/', $fin) && $ini < $fin) {
                            $cleanTramos[] = ['inicio' => $ini, 'fin' => $fin];
                        }
                    }
                }
                if ($activo && count($cleanTramos) > 0) {
                    $hasActiveDay = true;
                    $normSpec[$k] = ['activo' => true, 'tramos' => $cleanTramos];
                } else {
                    $normSpec[$k] = ['activo' => false, 'tramos' => []];
                }
            }
            if ($hasActiveDay) {
                $horarios_especificos_json = json_encode($normSpec, JSON_UNESCAPED_UNICODE);
            }
        }
    }

    // Si no tiene pases asignados, se le debe obligar que ponga el precio
    if (!$tienePases && $precio <= 0) {
        echo json_encode([
            'success' => false, 
            'error' => 'Debes ingresar un precio para el servicio, o configurar al menos un paquete de pases si el valor depende de los cupos.'
        ]);
        exit;
    }

    // =========================================================================
    // FUNCIÓN DE OPTIMIZACIÓN DE IMÁGENES (Redimensión y conversión a WebP)
    // =========================================================================
    function optimizarImagen($origen, $destino, $calidad = 80, $max_resolucion = 1000) {
        $info = @getimagesize($origen);
        if (!$info) return false;

        $mime = $info['mime'];
        switch ($mime) {
            case 'image/jpeg': $imagen = @imagecreatefromjpeg($origen); break;
            case 'image/png': $imagen = @imagecreatefrompng($origen); break;
            case 'image/webp': $imagen = @imagecreatefromwebp($origen); break;
            case 'image/gif': $imagen = @imagecreatefromgif($origen); break;
            default: return false;
        }
        if (!$imagen) return false;

        $ancho = imagesx($imagen);
        $alto = imagesy($imagen);
        $nuevo_ancho = $ancho; $nuevo_alto = $alto;

        if ($ancho > $max_resolucion || $alto > $max_resolucion) {
            $ratio = $ancho / $alto;
            if ($ancho > $alto) { $nuevo_ancho = $max_resolucion; $nuevo_alto = $max_resolucion / $ratio; } 
            else { $nuevo_alto = $max_resolucion; $nuevo_ancho = $max_resolucion * $ratio; }
        }

        $nueva_imagen = imagecreatetruecolor($nuevo_ancho, $nuevo_alto);
        imagealphablending($nueva_imagen, false);
        imagesavealpha($nueva_imagen, true);
        $transparente = imagecolorallocatealpha($nueva_imagen, 255, 255, 255, 127);
        imagefilledrectangle($nueva_imagen, 0, 0, $nuevo_ancho, $nuevo_alto, $transparente);
        imagecopyresampled($nueva_imagen, $imagen, 0, 0, 0, 0, $nuevo_ancho, $nuevo_alto, $ancho, $alto);
        imagedestroy($imagen);
        $exito = imagewebp($nueva_imagen, $destino, $calidad);
        imagedestroy($nueva_imagen);
        return $exito;
    }

    // Procesar archivo de foto si se envió uno desde la computadora
    if (isset($_FILES['foto_profesional_file']) && $_FILES['foto_profesional_file']['error'] === UPLOAD_ERR_OK) {
        $file = $_FILES['foto_profesional_file'];
        $allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        
        if (in_array($file['type'], $allowedTypes) && $file['size'] <= 2 * 1024 * 1024) {
            $uploadDir = dirname(__DIR__) . '/uploads/profesionales/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }
            // Forzamos la extensión WebP y optimizamos (Max: 800px para perfiles)
            $filename = 'prof_' . $id_negocio . '_' . time() . '_' . rand(100,999) . '.webp';
            if (optimizarImagen($file['tmp_name'], $uploadDir . $filename, 80, 800)) {
                $foto_profesional = 'uploads/profesionales/' . $filename;
            }
        }
    }

    // Procesar imágenes del servicio
    $uploadDirServ = dirname(__DIR__) . '/uploads/servicios/';
    if (!is_dir($uploadDirServ)) mkdir($uploadDirServ, 0755, true);
    $maxSize = 2 * 1024 * 1024; // Límite de 2MB
    
    for ($i = 1; $i <= 3; $i++) {
        $key = "imagen{$i}_file";
        if (isset($_FILES[$key]) && $_FILES[$key]['error'] === UPLOAD_ERR_OK) {
            $file = $_FILES[$key];
            if ($file['size'] > $maxSize) {
                http_response_code(413);
                echo json_encode(['success' => false, 'error' => "La imagen {$i} del servicio es demasiado pesada. El límite es 2MB."]);
                exit;
            }

            // Forzamos la extensión WebP y optimizamos (Max: 1000px para servicios)
            $filename = "serv_{$id_negocio}_{$i}_" . time() . ".webp";

            if (optimizarImagen($_FILES[$key]['tmp_name'], $uploadDirServ . $filename, 80, 1000)) {
                ${"imagen".$i} = 'uploads/servicios/' . $filename;
            }
        }
    }

    try {
        if ($isProfPost && $id) {
            $stmtOwnSvc = $pdo->prepare("SELECT profesional FROM servicios WHERE id = :id AND id_negocio = :id_negocio LIMIT 1");
            $stmtOwnSvc->execute(['id' => $id, 'id_negocio' => $id_negocio]);
            $existingOwner = $stmtOwnSvc->fetchColumn();
            if ($existingOwner === false || strcasecmp(trim((string)$existingOwner), trim((string)$ctxSvcPost['nombre_completo'])) !== 0) {
                echo json_encode(['success' => false, 'error' => 'Solo puedes editar los servicios asignados a tu perfil.']);
                exit;
            }
        }

        // Verificar si ya existe un servicio idéntico (mismo nombre, duración y profesional)
        if ($id) {
            $stmtCheck = $pdo->prepare("SELECT id FROM servicios WHERE id_negocio = :id_negocio AND nombre_servicio = :nombre AND duracion_minutos = :duracion AND profesional = :profesional AND id != :id LIMIT 1");
            $stmtCheck->execute(['id_negocio' => $id_negocio, 'nombre' => $nombre, 'duracion' => $duracion, 'profesional' => $profesional, 'id' => $id]);
        } else {
            $stmtCheck = $pdo->prepare("SELECT id FROM servicios WHERE id_negocio = :id_negocio AND nombre_servicio = :nombre AND duracion_minutos = :duracion AND profesional = :profesional LIMIT 1");
            $stmtCheck->execute(['id_negocio' => $id_negocio, 'nombre' => $nombre, 'duracion' => $duracion, 'profesional' => $profesional]);
        }

        if ($stmtCheck->fetch()) {
            echo json_encode(['success' => false, 'error' => 'Este servicio ya se encuentra registrado para este mismo profesional con la misma duración.']);
            exit;
        }

        if ($id) {
            $stmt = $pdo->prepare("UPDATE servicios SET nombre_servicio = :nombre, duracion_minutos = :duracion, precio = :precio, precio_sena = :precio_sena, capacidad = :capacidad, cupo_maximo = :cupo_maximo, descripcion = :descripcion, profesional = :profesional, email_profesional = :email_profesional, foto_profesional = :foto_profesional, imagen1 = :imagen1, imagen2 = :imagen2, imagen3 = :imagen3, icono = :icono, color = :color, precios_paquetes_json = :paquetes, horarios_especificos_json = :horarios_esp, tipo_servicio = :tipo_servicio, grupo_pase = :grupo_pase WHERE id = :id AND id_negocio = :id_negocio");
            $stmt->execute(['nombre' => $nombre, 'duracion' => $duracion, 'precio' => $precio, 'precio_sena' => $precio_sena, 'capacidad' => $capacidad, 'cupo_maximo' => $cupo_maximo, 'descripcion' => $descripcion, 'profesional' => $profesional, 'email_profesional' => $email_profesional, 'foto_profesional' => $foto_profesional, 'imagen1' => $imagen1, 'imagen2' => $imagen2, 'imagen3' => $imagen3, 'icono' => $icono, 'color' => $color, 'paquetes' => $precios_paquetes_json, 'horarios_esp' => $horarios_especificos_json, 'tipo_servicio' => $tipo_servicio, 'grupo_pase' => $grupo_pase, 'id' => $id, 'id_negocio' => $id_negocio]);
        } else {
            $stmt = $pdo->prepare("INSERT INTO servicios (id_negocio, nombre_servicio, duracion_minutos, precio, precio_sena, capacidad, cupo_maximo, descripcion, profesional, email_profesional, foto_profesional, imagen1, imagen2, imagen3, icono, color, precios_paquetes_json, horarios_especificos_json, tipo_servicio, grupo_pase) VALUES (:id_negocio, :nombre, :duracion, :precio, :precio_sena, :capacidad, :cupo_maximo, :descripcion, :profesional, :email_profesional, :foto_profesional, :imagen1, :imagen2, :imagen3, :icono, :color, :paquetes, :horarios_esp, :tipo_servicio, :grupo_pase)");
            $stmt->execute(['id_negocio' => $id_negocio, 'nombre' => $nombre, 'duracion' => $duracion, 'precio' => $precio, 'precio_sena' => $precio_sena, 'capacidad' => $capacidad, 'cupo_maximo' => $cupo_maximo, 'descripcion' => $descripcion, 'profesional' => $profesional, 'email_profesional' => $email_profesional, 'foto_profesional' => $foto_profesional, 'imagen1' => $imagen1, 'imagen2' => $imagen2, 'imagen3' => $imagen3, 'icono' => $icono, 'color' => $color, 'paquetes' => $precios_paquetes_json, 'horarios_esp' => $horarios_especificos_json, 'tipo_servicio' => $tipo_servicio, 'grupo_pase' => $grupo_pase]);
        }

        // Auto-sincronizar el profesional a la tabla personal_negocio y usuarios (Mi Equipo)
        if (!empty($profesional) && $profesional !== 'Cualquiera (Sin preferencia)' && $profesional !== 'Cualquiera') {
            $profTrim = trim($profesional);
            
            // 1. Verificar si ya existe el profesional en personal_negocio / usuarios para este negocio
            $stmtCheckProf = $pdo->prepare("
                SELECT u.id 
                FROM usuarios u
                JOIN personal_negocio pn ON u.id = pn.id_usuario
                WHERE pn.id_negocio = :id_negocio AND LOWER(TRIM(u.nombre_completo)) = LOWER(:nombre)
                LIMIT 1
            ");
            $stmtCheckProf->execute(['id_negocio' => $id_negocio, 'nombre' => $profTrim]);
            $existingProfId = $stmtCheckProf->fetchColumn();

            if (!$existingProfId) {
                // Si el profesional no existe aún en el equipo, crearlo automáticamente
                $cleanEmail = !empty($email_profesional) ? trim($email_profesional) : strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $profTrim)) . '_' . $id_negocio . '@agendatina.site';
                
                $stmtCheckEmail = $pdo->prepare("SELECT id FROM usuarios WHERE email = :email LIMIT 1");
                $stmtCheckEmail->execute(['email' => $cleanEmail]);
                $uId = $stmtCheckEmail->fetchColumn();

                if (!$uId) {
                    $hash = password_hash('profesional123', PASSWORD_DEFAULT);
                    try { $pdo->query("SELECT email_verificado FROM usuarios LIMIT 1"); }
                    catch(Exception $e) { try { $pdo->exec("ALTER TABLE usuarios ADD COLUMN email_verificado TINYINT DEFAULT 0"); } catch(Exception $e2) {} }
                    $stmtInsU = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, role, email_verificado, fecha_creacion) VALUES (:nombre, :email, :pass, 'profesional', 0, NOW())");
                    $stmtInsU->execute(['nombre' => $profTrim, 'email' => $cleanEmail, 'pass' => $hash]);
                    $uId = $pdo->lastInsertId();
                }

                if ($uId) {
                    require_once __DIR__ . '/helpers/permisos_helper.php';
                    $defaultPerms = json_encode(obtenerPermisosPorDefecto('profesional'));
                    $stmtInsPn = $pdo->prepare("INSERT IGNORE INTO personal_negocio (id_negocio, id_usuario, rol_en_local, permisos) VALUES (:id_negocio, :id_usuario, 'profesional', :permisos)");
                    $stmtInsPn->execute(['id_negocio' => $id_negocio, 'id_usuario' => $uId, 'permisos' => $defaultPerms]);
                }
            }

            // 2. Auto-sincronizar a configuracion_web.profesionales_json (Mi Web)
            $stmtCw = $pdo->prepare("SELECT profesionales_json FROM configuracion_web WHERE id_negocio = :id_negocio");
            $stmtCw->execute(['id_negocio' => $id_negocio]);
            $cw = $stmtCw->fetch();
            $profs = [];
            if ($cw && !empty($cw['profesionales_json'])) {
                $profs = json_decode($cw['profesionales_json'], true);
                if (!is_array($profs)) $profs = [];
            }
            $found = false;
            foreach ($profs as &$p) {
                if ($p['nombre'] === $profTrim) {
                    $found = true;
                    if (!empty($foto_profesional) && empty($p['foto'])) {
                        $p['foto'] = $foto_profesional;
                    }
                    break;
                }
            }
            if (!$found) {
                $profs[] = ['nombre' => $profTrim, 'descripcion' => '', 'foto' => $foto_profesional];
            }
            $pdo->prepare("UPDATE configuracion_web SET profesionales_json = :json WHERE id_negocio = :id_negocio")
                ->execute(['json' => json_encode($profs), 'id_negocio' => $id_negocio]);
        }

        echo json_encode(['success' => true]);
    } catch (PDOException $e) {
        echo json_encode(['success' => false, 'error' => 'Error al guardar el servicio: ' . $e->getMessage()]);
    }
    exit;
}

// =========================================================================
// ELIMINAR SERVICIO (MÉTODO DELETE O POST CON action=delete)
// =========================================================================
if ($isDeleteRequest) {
    if (!isset($_SESSION['id_negocio'])) {
        echo json_encode(['success' => false, 'error' => 'No autorizado.']);
        exit;
    }
    
    $id_negocio = (int)$_SESSION['id_negocio'];
    require_once __DIR__ . '/helpers/permisos_helper.php';
    $ctxDel = sincronizarPermisosSesion($pdo, $id_negocio, $_SESSION['user_id'] ?? null);
    $userRole = !empty($ctxDel['rol_en_local']) ? $ctxDel['rol_en_local'] : ($_SESSION['rol_en_local'] ?? 'admin');
    $userNombre = !empty($ctxDel['nombre_completo']) ? trim($ctxDel['nombre_completo']) : trim($_SESSION['nombre_completo'] ?? '');

    // Leer ID de forma tolerante (URL param, payload POST, form-urlencoded o JSON)
    $id = isset($_GET['id']) ? (int)$_GET['id'] : (isset($deletePayload['id']) ? (int)$deletePayload['id'] : 0);
    if (!$id) {
        $rawInput = file_get_contents('php://input');
        parse_str($rawInput, $delParams);
        $id = isset($delParams['id']) ? (int)$delParams['id'] : 0;
        if (!$id) {
            $jsonInput = json_decode($rawInput, true);
            $id = isset($jsonInput['id']) ? (int)$jsonInput['id'] : 0;
        }
    }

    if (!$id) {
        echo json_encode(['success' => false, 'error' => 'ID de servicio no proporcionado.']);
        exit;
    }

    // 1. Obtener datos del servicio a eliminar
    $stmtSvc = $pdo->prepare("SELECT id, nombre_servicio, profesional FROM servicios WHERE id = :id AND id_negocio = :id_negocio LIMIT 1");
    $stmtSvc->execute(['id' => $id, 'id_negocio' => $id_negocio]);
    $svc = $stmtSvc->fetch(PDO::FETCH_ASSOC);

    if (!$svc) {
        echo json_encode(['success' => false, 'error' => 'Servicio no encontrado en este negocio.']);
        exit;
    }

    $profServicio = trim($svc['profesional'] ?? '');
    $esMio = (!empty($userNombre) && !empty($profServicio) && strcasecmp($profServicio, $userNombre) === 0);

    // 2. Si es profesional y el servicio NO le pertenece, enviar solicitud al administrador
    if ($userRole === 'profesional' && !$esMio) {
        // Auto-migrar columnas de metadatos y rol_destino en notificaciones
        try { $pdo->query("SELECT metadata_json FROM notificaciones LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE notificaciones ADD COLUMN metadata_json TEXT DEFAULT NULL"); } catch(Throwable $ex) {} }
        
        try { $pdo->query("SELECT rol_destino FROM notificaciones LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE notificaciones ADD COLUMN rol_destino VARCHAR(50) DEFAULT 'todos'"); } catch(Throwable $ex) {} }

        $titulo = "Solicitud de eliminación de servicio";
        $mensaje = "El profesional '{$userNombre}' solicitó eliminar el servicio '{$svc['nombre_servicio']}'.";
        $metaJson = json_encode([
            'tipo' => 'solicitud_eliminar_servicio',
            'id_servicio' => $id,
            'nombre_servicio' => $svc['nombre_servicio'],
            'solicitado_por' => $userNombre
        ]);

        $stmtNotif = $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, metadata_json, rol_destino, fecha) VALUES (?, ?, ?, ?, 'admin', NOW())");
        $stmtNotif->execute([$id_negocio, $titulo, $mensaje, $metaJson]);

        echo json_encode([
            'success' => false,
            'solicitud_enviada' => true,
            'message' => "Este servicio pertenece a otro profesional ({$profServicio}). Se envió la solicitud de eliminación al administrador del negocio."
        ]);
        exit;
    }

    // 3. Eliminación autorizada (dueño/admin o profesional dueño de este servicio)
    try {
        $pdo->beginTransaction();

        // 3.1 Eliminar turnos futuros que se habían asignado con este servicio
        try {
            $stmtDelTurnos = $pdo->prepare("
                DELETE FROM turnos 
                WHERE id_negocio = :id_negocio 
                  AND (id_servicio = :id OR LOWER(TRIM(servicio)) = LOWER(TRIM(:nom_servicio)))
                  AND (fecha > CURDATE() OR (fecha = CURDATE() AND hora >= CURTIME()))
            ");
            $stmtDelTurnos->execute([
                'id_negocio' => $id_negocio,
                'id' => $id,
                'nom_servicio' => $svc['nombre_servicio']
            ]);
        } catch (Throwable $eDelTurnos) {
            error_log("Aviso limpieza turnos futuros al eliminar servicio {$id}: " . $eDelTurnos->getMessage());
        }

        // 3.2 Desvincular id_servicio de los turnos pasados conservando intacto el historial
        try {
            $stmtUnlinkPast = $pdo->prepare("
                UPDATE turnos 
                SET id_servicio = NULL 
                WHERE id_negocio = :id_negocio AND id_servicio = :id
            ");
            $stmtUnlinkPast->execute([
                'id_negocio' => $id_negocio,
                'id' => $id
            ]);
        } catch (Throwable $eUnlinkTurnos) {
            error_log("Aviso desvincular turnos pasados al eliminar servicio {$id}: " . $eUnlinkTurnos->getMessage());
        }

        // 3.3 Eliminar el servicio del catálogo
        $stmtDelSvc = $pdo->prepare("DELETE FROM servicios WHERE id = :id AND id_negocio = :id_negocio");
        $stmtDelSvc->execute(['id' => $id, 'id_negocio' => $id_negocio]);

        if ($pdo->inTransaction()) {
            $pdo->commit();
        }

        echo json_encode([
            'success' => true, 
            'message' => 'Servicio eliminado correctamente. Los turnos futuros fueron cancelados y se conservó el historial de turnos pasados.'
        ]);
        exit;

    } catch (Throwable $eDel) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        echo json_encode(['success' => false, 'error' => 'Error al eliminar el servicio: ' . $eDel->getMessage()]);
        exit;
    }
}