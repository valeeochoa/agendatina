<?php
ob_start();
ini_set('display_errors', 0);
session_start();
header('Content-Type: application/json; charset=utf-8');

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as PHPMailerException;

require_once __DIR__ . '/phpmailer/Exception.php';
require_once __DIR__ . '/phpmailer/PHPMailer.php';
require_once __DIR__ . '/phpmailer/SMTP.php';

// Asegurarnos de que el superadministrador SIEMPRE trabaje en la base de datos real
if (isset($_SESSION['is_demo'])) {
    unset($_SESSION['is_demo']);
}

// =========================================================================
// BARRERA DE SEGURIDAD: Bloquea el acceso si no es el administrador
// =========================================================================
if ((!isset($_SESSION['is_superadmin']) || $_SESSION['is_superadmin'] !== true) && (!isset($_SESSION['admin_logged_in']) || $_SESSION['admin_logged_in'] !== true)) {
    if (ob_get_length()) ob_clean();
    echo json_encode(['success' => false, 'error' => 'Acceso denegado. Inicia sesión como Super Admin.']);
    exit;
}

// Liberar bloqueo de sesión inmediatamente para permitir peticiones concurrentes
session_write_close();

require_once __DIR__ . '/conexion.php';

// Forzar modo de excepciones para evitar fallos silenciosos en la base de datos (Ej: al hacer DELETE)
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

/**
 * Resuelve la fecha real del último pago: prioriza la fecha en que el cliente subió
 * el comprobante (no la fecha en que el SuperAdmin lo aprobó).
 */
function resolveFechaUltimoComprobante(PDO $pdo, int $idNegocio, int $comprobanteId = 0): string {
    try {
        if ($comprobanteId > 0) {
            $st = $pdo->prepare("SELECT fecha_pago FROM comprobantes_pago WHERE id = ? AND id_negocio = ? LIMIT 1");
            $st->execute([$comprobanteId, $idNegocio]);
            $f = $st->fetchColumn();
            if (!empty($f)) return (string)$f;
        }
        $stLast = $pdo->prepare("SELECT fecha_pago FROM comprobantes_pago WHERE id_negocio = ? AND COALESCE(estado, '') <> 'rechazado' ORDER BY fecha_pago DESC, id DESC LIMIT 1");
        $stLast->execute([$idNegocio]);
        $fLast = $stLast->fetchColumn();
        if (!empty($fLast)) return (string)$fLast;
    } catch (Throwable $e) {}

    try {
        $stNeg = $pdo->prepare("SELECT fecha_subida_comprobante FROM negocios WHERE id = ? LIMIT 1");
        $stNeg->execute([$idNegocio]);
        $fSub = $stNeg->fetchColumn();
        if (!empty($fSub)) return (string)$fSub;
    } catch (Throwable $e) {}

    return date('Y-m-d H:i:s');
}

// =========================================================================
// Asegurar que las columnas existan dinámicamente (una sola vez por versión)
// Evita errores si la Base de Datos no tiene estos campos aún agregados.
// =========================================================================
$_adminMigFlag = sys_get_temp_dir() . '/agendatina_mig_admin_' . (int)@filemtime(__FILE__) . '.flag';
if (!file_exists($_adminMigFlag)) {
try { $pdo->query("SELECT plan FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN plan VARCHAR(50) DEFAULT 'Basico'"); }

try { $pdo->query("SELECT max_profesionales FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN max_profesionales INT DEFAULT 1"); }

try { $pdo->query("SELECT estado_pago FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN estado_pago VARCHAR(50) DEFAULT 'prueba'"); }

try { $pdo->query("SELECT fecha_eliminado FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_eliminado DATETIME DEFAULT NULL"); }

try { $pdo->query("SELECT nombre_completo FROM usuarios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE usuarios ADD COLUMN nombre_completo VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT fecha_alta FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_alta DATETIME DEFAULT CURRENT_TIMESTAMP"); }

try { $pdo->query("SELECT ruta FROM negocios LIMIT 1"); } 
catch(Exception $e) { 
    try {
        $pdo->exec("ALTER TABLE negocios CHANGE subdominio ruta VARCHAR(255)"); 
    } catch(Exception $e2) {
        $pdo->exec("ALTER TABLE negocios ADD COLUMN ruta VARCHAR(255) DEFAULT ''"); 
    }
}

try { $pdo->query("SELECT ultimo_pago FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN ultimo_pago DATETIME DEFAULT NULL"); }

try { $pdo->query("SELECT fecha_subida_comprobante FROM negocios LIMIT 1"); }
catch(Exception $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_subida_comprobante DATETIME DEFAULT NULL"); } catch(Exception $e2) {} }

try { $pdo->query("SELECT dias_prueba FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN dias_prueba INT DEFAULT 30"); }
try { $pdo->exec("ALTER TABLE negocios MODIFY COLUMN dias_prueba INT DEFAULT 30"); } catch(Exception $e) {}
try { $pdo->exec("UPDATE negocios SET dias_prueba = 30 WHERE (dias_prueba IS NULL OR dias_prueba <= 0) AND (ruta NOT LIKE 'demo%')"); } catch(Exception $e) {}

try { $pdo->query("SELECT codigo_descuento FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN codigo_descuento VARCHAR(50) DEFAULT NULL"); }

try { $pdo->query("SELECT descuento_aplicado_pct FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN descuento_aplicado_pct INT DEFAULT 0"); }

try { $pdo->query("SELECT precio_pactado FROM negocios LIMIT 1"); } 
catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN precio_pactado DECIMAL(10,2) DEFAULT NULL"); } catch(Throwable $ex) {} }

try { $pdo->query("SELECT fecha_precio_pactado FROM negocios LIMIT 1"); } 
catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_precio_pactado DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Throwable $ex) {} }

try { $pdo->query("SELECT aviso_cambio_precio FROM negocios LIMIT 1"); } 
catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN aviso_cambio_precio TINYINT(1) DEFAULT 0"); } catch(Throwable $ex) {} }

try { $pdo->query("SELECT descuento_por_prof_pct FROM negocios LIMIT 1"); } 
catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN descuento_por_prof_pct DECIMAL(5,2) DEFAULT NULL"); } catch(Throwable $ex) {} }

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
} catch(Throwable $eHInit) {}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `codigos_descuento` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `codigo` VARCHAR(50) UNIQUE NOT NULL,
        `descuento_porcentaje` INT NOT NULL DEFAULT 10,
        `descripcion` TEXT DEFAULT NULL,
        `activo` TINYINT DEFAULT 1,
        `usos_count` INT DEFAULT 0,
        `fecha_creacion` DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch(Exception $e) {}

try { $pdo->query("SELECT comprobante FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN comprobante VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT id FROM notificaciones LIMIT 1"); } 
catch(Exception $e) { 
    $pdo->exec("CREATE TABLE notificaciones (
        id INT AUTO_INCREMENT PRIMARY KEY, 
        id_negocio INT NULL, 
        titulo VARCHAR(255), 
        mensaje TEXT, 
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP
    )"); 
}

try { $pdo->query("SELECT 1 FROM notificaciones_admin LIMIT 1"); } 
catch(Exception $e) { 
    $pdo->exec("CREATE TABLE notificaciones_admin (
        id INT AUTO_INCREMENT PRIMARY KEY, 
        segmento VARCHAR(100), 
        mensaje TEXT, 
        id_negocio INT NULL,
        fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
        leida BOOLEAN DEFAULT FALSE
    )"); 
}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `reportes_error` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `id_negocio` INT NULL,
        `nombre_negocio` VARCHAR(255) DEFAULT NULL,
        `id_usuario` INT NULL,
        `nombre_usuario` VARCHAR(255) DEFAULT NULL,
        `email_usuario` VARCHAR(255) DEFAULT NULL,
        `rol_usuario` VARCHAR(100) DEFAULT 'dueño',
        `tipo` VARCHAR(100) DEFAULT 'Reporte de Error',
        `modulo` VARCHAR(100) DEFAULT 'General',
        `descripcion` TEXT NOT NULL,
        `estado` VARCHAR(50) DEFAULT 'pendiente',
        `fecha` DATETIME DEFAULT CURRENT_TIMESTAMP,
        `fecha_resuelto` DATETIME DEFAULT NULL,
        `fecha_eliminado` DATETIME DEFAULT NULL,
        INDEX (`id_negocio`),
        INDEX (`estado`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch(Exception $e) {}

try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN nombre_negocio VARCHAR(255) DEFAULT NULL"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN id_usuario INT NULL"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN nombre_usuario VARCHAR(255) DEFAULT NULL"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN email_usuario VARCHAR(255) DEFAULT NULL"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN rol_usuario VARCHAR(100) DEFAULT 'dueño'"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN tipo VARCHAR(100) DEFAULT 'Reporte de Error'"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN modulo VARCHAR(100) DEFAULT 'General'"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN estado VARCHAR(50) DEFAULT 'pendiente'"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN fecha DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN fecha_resuelto DATETIME DEFAULT NULL"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE reportes_error ADD COLUMN fecha_eliminado DATETIME DEFAULT NULL"); } catch(Exception $e) {}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `admin_notas` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `id_negocio` INT NOT NULL,
        `nota` TEXT NULL,
        `nota_interna` TEXT NULL,
        `fecha` DATETIME DEFAULT CURRENT_TIMESTAMP,
        `fecha_actualizacion` DATETIME DEFAULT CURRENT_TIMESTAMP,
        `estado` VARCHAR(20) DEFAULT 'activo',
        `fecha_eliminado` DATETIME DEFAULT NULL,
        INDEX (id_negocio)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch(Exception $e) {}

try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN nota TEXT"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN nota_interna TEXT"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN fecha DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN fecha_actualizacion DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN estado VARCHAR(20) DEFAULT 'activo'"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE admin_notas ADD COLUMN fecha_eliminado DATETIME DEFAULT NULL"); } catch(Exception $e) {}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `comprobantes_pago` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `id_negocio` INT NOT NULL,
        `monto` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        `plan` VARCHAR(100) DEFAULT NULL,
        `archivo_path` VARCHAR(255) NOT NULL,
        `nombre_archivo` VARCHAR(255) NOT NULL,
        `fecha_pago` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        `estado` VARCHAR(50) DEFAULT 'aprobado',
        `notas` TEXT DEFAULT NULL,
        INDEX (`id_negocio`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch(Exception $e) {}

try {
    $stmtKeys = $pdo->query("SHOW KEYS FROM admin_notas WHERE Key_name = 'id_negocio' AND Non_unique = 0");
    if ($stmtKeys && $stmtKeys->fetch()) {
        $pdo->exec("ALTER TABLE admin_notas DROP INDEX id_negocio");
        $pdo->exec("ALTER TABLE admin_notas ADD INDEX (id_negocio)");
    }
} catch (Exception $e) {}

try { $pdo->query("SELECT descuento_porcentaje FROM configuracion_global LIMIT 1"); } 
catch(Exception $e) { 
    $pdo->exec("CREATE TABLE IF NOT EXISTS configuracion_global (
        id INT PRIMARY KEY DEFAULT 1,
        precio_basico DECIMAL(10,2) DEFAULT 8889,
        precio_intermedio DECIMAL(10,2) DEFAULT 11111,
        precio_premium DECIMAL(10,2) DEFAULT 16667
    )"); 
    $pdo->exec("INSERT IGNORE INTO configuracion_global (id, precio_basico, precio_intermedio, precio_premium) VALUES (1, 8889, 11111, 16667)");
}
try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN descuento_porcentaje INT DEFAULT 10"); } catch(Exception $ex) {}
try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN descuento_hasta DATETIME DEFAULT NULL"); } catch(Exception $ex) {}
try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN dias_prueba_defecto INT DEFAULT 30"); } catch(Exception $ex) {}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `configuracion_web` (
        `id` INT AUTO_INCREMENT PRIMARY KEY,
        `id_negocio` INT NOT NULL,
        `tipo_calendario` VARCHAR(50) DEFAULT 'clasico',
        INDEX (`id_negocio`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN tipo_calendario VARCHAR(50) DEFAULT 'clasico'"); } catch(Exception $e) {}

// Ampliar la columna password para que no corte la encriptación
try { $pdo->exec("ALTER TABLE usuarios MODIFY password VARCHAR(255)"); } catch(Exception $e) {}

// Columnas adicionales verificadas antes en cada GET
try { $pdo->query("SELECT email_verificado FROM usuarios LIMIT 1"); } catch (Throwable $eEv) { try { $pdo->exec("ALTER TABLE usuarios ADD COLUMN email_verificado TINYINT DEFAULT 0"); } catch (Throwable $eEv2) {} }
try { $pdo->query("SELECT rubro FROM negocios LIMIT 1"); } catch (Throwable $eC1) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN rubro VARCHAR(100) DEFAULT NULL"); } catch (Throwable $eC1b) {} }
try { $pdo->query("SELECT cuestionario_completado FROM negocios LIMIT 1"); } catch (Throwable $eC2) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_completado TINYINT(1) DEFAULT 0"); } catch (Throwable $eC2b) {} }
try { $pdo->query("SELECT cuestionario_json FROM negocios LIMIT 1"); } catch (Throwable $eC3) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_json LONGTEXT DEFAULT NULL"); } catch (Throwable $eC3b) {} }
try { $pdo->query("SELECT cuestionario_fecha FROM negocios LIMIT 1"); } catch (Throwable $eC4) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_fecha DATETIME DEFAULT NULL"); } catch (Throwable $eC4b) {} }
@file_put_contents($_adminMigFlag, '1');
}

$method = $_SERVER['REQUEST_METHOD'];

// =========================================================================
// OBTENER TODOS LOS CLIENTES (MÉTODO GET)
// =========================================================================
if ($method === 'GET') {
    // Liberar la sesión para evitar bloqueos
    session_write_close();

    // Verificación de disponibilidad de URL / Ruta para el Admin
    if (isset($_GET['action']) && $_GET['action'] === 'check_ruta') {
        $rutaCheck = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($_GET['ruta'] ?? '')));
        $id_negocio = isset($_GET['id_negocio']) ? (int)$_GET['id_negocio'] : 0;
        
        if (empty($rutaCheck) || strlen($rutaCheck) < 3) {
            echo json_encode([
                'success' => true, 
                'available' => false, 
                'status' => 'invalid', 
                'message' => 'Mínimo 3 caracteres (letras, números o guiones)'
            ]);
            exit;
        }

        // 1. Si id_negocio > 0, verificar si es la propia dirección actual del negocio
        if ($id_negocio > 0) {
            try {
                $pdo->query("SELECT subdominio FROM negocios LIMIT 1");
                $stmtOwn = $pdo->prepare("SELECT id FROM negocios WHERE id = ? AND (LOWER(TRIM(ruta)) = ? OR (subdominio IS NOT NULL AND LOWER(TRIM(subdominio)) = ?))");
            } catch(Exception $e) {
                $stmtOwn = $pdo->prepare("SELECT id FROM negocios WHERE id = ? AND LOWER(TRIM(ruta)) = ?");
            }
            $stmtOwn->execute([$id_negocio, $rutaCheck, $rutaCheck]);
            if ($stmtOwn->fetch()) {
                echo json_encode([
                    'success' => true, 
                    'available' => true, 
                    'status' => 'own', 
                    'message' => 'Es la URL actual de este negocio'
                ]);
                exit;
            }
        }

        // 2. Verificar si está ocupada por OTRO negocio
        try {
            $pdo->query("SELECT subdominio FROM negocios LIMIT 1");
            if ($id_negocio > 0) {
                $stmtCheck = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE (LOWER(TRIM(ruta)) = :ruta OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = :ruta)) AND id != :id LIMIT 1");
                $stmtCheck->execute(['ruta' => $rutaCheck, 'id' => $id_negocio]);
            } else {
                $stmtCheck = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = :ruta) LIMIT 1");
                $stmtCheck->execute(['ruta' => $rutaCheck]);
            }
        } catch (Exception $e) {
            if ($id_negocio > 0) {
                $stmtCheck = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta AND id != :id LIMIT 1");
                $stmtCheck->execute(['ruta' => $rutaCheck, 'id' => $id_negocio]);
            } else {
                $stmtCheck = $pdo->prepare("SELECT id, nombre_fantasia FROM negocios WHERE LOWER(TRIM(ruta)) = :ruta LIMIT 1");
                $stmtCheck->execute(['ruta' => $rutaCheck]);
            }
        }

        $otherBiz = $stmtCheck->fetch(PDO::FETCH_ASSOC);
        if ($otherBiz) {
            echo json_encode([
                'success' => true, 
                'available' => false, 
                'status' => 'taken', 
                'id_empresa' => $otherBiz['id'],
                'message' => 'En uso por empresa ID #' . $otherBiz['id']
            ]);
        } else {
            echo json_encode([
                'success' => true, 
                'available' => true, 
                'status' => 'available', 
                'message' => 'URL disponible'
            ]);
        }
        exit;
    }

    // Ejecutar auto-suspensión silenciosa antes de devolver los datos a la tabla (excluyendo negocios que subieron comprobante 'pendiente_revision')
    try {
        $pdo->exec("UPDATE negocios n 
                    LEFT JOIN configuracion_global cg ON cg.id = 1 
                    SET n.estado_pago = 'suspendido' 
                    WHERE n.estado_pago NOT IN ('pendiente_revision', 'suspendido') 
                      AND (
                          (n.estado_pago = 'prueba' AND DATEDIFF(NOW(), n.fecha_alta) > (COALESCE(n.dias_prueba, cg.dias_prueba_defecto, 15) + 10)) 
                          OR (n.estado_pago = 'beta' AND DATEDIFF(NOW(), n.fecha_alta) > 45) 
                          OR (n.estado_pago IN ('activo', 'pagado') AND n.ultimo_pago IS NOT NULL AND DATEDIFF(NOW(), n.ultimo_pago) > 40)
                      )");
    } catch(Exception $e) {}

    try {
        $negocios = [];

        try {
            $stmt = $pdo->query("
            SELECT n.id, n.nombre_fantasia, n.ruta, n.plan, n.max_profesionales, n.estado_pago, n.fecha_alta, n.dias_prueba,
                   n.ultimo_pago, n.fecha_subida_comprobante, n.comprobante, n.codigo_descuento, n.descuento_aplicado_pct, n.descuento_por_prof_pct, n.precio_pactado, u.nombre_completo, u.email, COALESCE(u.email_verificado, 0) AS email_verificado, u.id AS id_usuario_admin,
                   n.rubro, COALESCE(n.cuestionario_completado, 0) AS cuestionario_completado, n.cuestionario_json, n.cuestionario_fecha,
                   COALESCE(cw.tipo_calendario, 'clasico') AS tipo_calendario,
                   an.nota AS nota_interna
            FROM negocios n
            LEFT JOIN personal_negocio pn ON n.id = pn.id_negocio AND pn.rol_en_local = 'admin'
            LEFT JOIN usuarios u ON pn.id_usuario = u.id
            LEFT JOIN configuracion_web cw ON n.id = cw.id_negocio
            LEFT JOIN (
                SELECT an1.id_negocio, an1.nota
                FROM admin_notas an1
                INNER JOIN (
                    SELECT id_negocio, MAX(id) AS max_id
                    FROM admin_notas
                    WHERE (estado IS NULL OR estado != 'eliminado') AND nota IS NOT NULL AND TRIM(nota) != ''
                    GROUP BY id_negocio
                ) latest ON an1.id = latest.max_id
            ) an ON n.id = an.id_negocio
            WHERE (n.ruta IS NULL OR n.ruta NOT LIKE 'demo%') 
              AND (u.email IS NULL OR u.email NOT LIKE 'demo%') 
              AND (n.nombre_fantasia IS NULL OR n.nombre_fantasia NOT LIKE '%Demo%')
              AND (n.estado_pago != 'eliminado' OR n.estado_pago IS NULL)
              AND (n.fecha_eliminado IS NULL)
            ORDER BY n.id DESC
        ");
        $negocios = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
    } catch (Throwable $eMainSelect) {
        // Fallback ultra-seguro y resiliente: consulta sin columnas que puedan no existir aún
        try {
            $stmt = $pdo->query("
                SELECT n.id, n.nombre_fantasia, n.ruta, n.plan, n.max_profesionales, n.estado_pago, n.fecha_alta, n.dias_prueba,
                       n.ultimo_pago, n.comprobante, u.nombre_completo, u.email, COALESCE(u.email_verificado, 0) AS email_verificado, u.id AS id_usuario_admin,
                       COALESCE(cw.tipo_calendario, 'clasico') AS tipo_calendario,
                       an.nota AS nota_interna
                FROM negocios n
                LEFT JOIN personal_negocio pn ON n.id = pn.id_negocio AND pn.rol_en_local = 'admin'
                LEFT JOIN usuarios u ON pn.id_usuario = u.id
                LEFT JOIN configuracion_web cw ON n.id = cw.id_negocio
                LEFT JOIN (
                    SELECT an1.id_negocio, an1.nota
                    FROM admin_notas an1
                    INNER JOIN (
                        SELECT id_negocio, MAX(id) AS max_id
                        FROM admin_notas
                        WHERE (estado IS NULL OR estado != 'eliminado') AND nota IS NOT NULL AND TRIM(nota) != ''
                        GROUP BY id_negocio
                    ) latest ON an1.id = latest.max_id
                ) an ON n.id = an.id_negocio
                WHERE (n.ruta IS NULL OR n.ruta NOT LIKE 'demo%') 
                  AND (u.email IS NULL OR u.email NOT LIKE 'demo%') 
                  AND (n.nombre_fantasia IS NULL OR n.nombre_fantasia NOT LIKE '%Demo%')
                  AND (n.estado_pago != 'eliminado' OR n.estado_pago IS NULL)
                  AND (n.fecha_eliminado IS NULL)
                ORDER BY n.id DESC
            ");
            $negocios = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
        } catch (Throwable $eFallback) {
            try {
                $stmt = $pdo->query("SELECT id, nombre_fantasia, ruta, plan, max_profesionales, estado_pago, fecha_alta FROM negocios WHERE (ruta IS NULL OR ruta NOT LIKE 'demo%') AND (fecha_eliminado IS NULL) ORDER BY id DESC");
                $negocios = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
            } catch (Throwable $eMin) {
                $negocios = [];
            }
        }
        foreach ($negocios as &$neg) {
            if (!isset($neg['precio_pactado'])) $neg['precio_pactado'] = null;
            if (!isset($neg['codigo_descuento'])) $neg['codigo_descuento'] = null;
            if (!isset($neg['descuento_aplicado_pct'])) $neg['descuento_aplicado_pct'] = 0;
            if (!isset($neg['descuento_por_prof_pct'])) $neg['descuento_por_prof_pct'] = null;
            if (!isset($neg['tipo_calendario'])) $neg['tipo_calendario'] = 'clasico';
            if (!isset($neg['nota_interna'])) $neg['nota_interna'] = null;
            if (!isset($neg['rubro'])) $neg['rubro'] = null;
            if (!isset($neg['cuestionario_completado'])) $neg['cuestionario_completado'] = 0;
            if (!isset($neg['cuestionario_json'])) $neg['cuestionario_json'] = null;
            if (!isset($neg['cuestionario_fecha'])) $neg['cuestionario_fecha'] = null;
        }
        unset($neg);
    }
        
        // Obtener la lista de profesionales de cada negocio
        $stmtProfs = $pdo->query("
            SELECT pn.id_negocio, u.id as id_usuario, u.nombre_completo, u.email, pn.rol_en_local
            FROM usuarios u 
            JOIN personal_negocio pn ON u.id = pn.id_usuario 
        ");
        $todos_profesionales = $stmtProfs ? $stmtProfs->fetchAll(PDO::FETCH_ASSOC) : [];
        
        $stmtProfCounts = $pdo->query("SELECT id_negocio, COUNT(*) as total_profs FROM personal_negocio GROUP BY id_negocio");
        $counts_profesionales = $stmtProfCounts ? $stmtProfCounts->fetchAll(PDO::FETCH_KEY_PAIR) : [];

        // Obtener la cantidad de turnos totales y comprobantes por negocio
        $stmtTurnosCount = $pdo->query("SELECT id_negocio, COUNT(*) as total_turnos FROM turnos GROUP BY id_negocio");
        $counts_turnos = $stmtTurnosCount ? $stmtTurnosCount->fetchAll(PDO::FETCH_KEY_PAIR) : [];

        // Obtener la cantidad de alumnos por negocio (para negocios con Portal de Alumnos)
        $counts_alumnos = [];
        try {
            $stmtAlumnosCount = $pdo->query("SELECT id_negocio, COUNT(*) as total_alumnos FROM clientes_negocio GROUP BY id_negocio");
            $counts_alumnos = $stmtAlumnosCount ? $stmtAlumnosCount->fetchAll(PDO::FETCH_KEY_PAIR) : [];
        } catch(Throwable $exAlumnos) {}

        // Auto-crear tabla de comprobantes de pago si aún no existe
        try {
            $pdo->exec("CREATE TABLE IF NOT EXISTS `comprobantes_pago` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `id_negocio` INT NOT NULL,
              `monto` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
              `plan` VARCHAR(100) DEFAULT NULL,
              `archivo_path` VARCHAR(255) NOT NULL,
              `nombre_archivo` VARCHAR(255) NOT NULL,
              `fecha_pago` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              `estado` VARCHAR(50) DEFAULT 'aprobado',
              `notas` TEXT DEFAULT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        } catch(Throwable $exTbl) {}

        $todos_comprobantes = [];
        try {
            $stmtComprobantes = $pdo->query("SELECT id, id_negocio, monto, plan, archivo_path, nombre_archivo, fecha_pago, estado, notas FROM comprobantes_pago ORDER BY fecha_pago DESC");
            if ($stmtComprobantes) {
                $todos_comprobantes = $stmtComprobantes->fetchAll(PDO::FETCH_ASSOC);
            }
        } catch (Throwable $exComp) {
            $todos_comprobantes = [];
        }

        foreach ($negocios as &$negocio) {
            $profsList = array_values(array_filter($todos_profesionales, function($p) use ($negocio) {
                return $p['id_negocio'] == $negocio['id'];
            }));
            $negocio['profesionales'] = $profsList;
            $realCount = isset($counts_profesionales[$negocio['id']]) ? (int)$counts_profesionales[$negocio['id']] : max(1, count($profsList));
            $negocio['profesionales_count'] = max(1, $realCount);
            $negocio['turnos_count'] = isset($counts_turnos[$negocio['id']]) ? (int)$counts_turnos[$negocio['id']] : 0;
            $negocio['alumnos_count'] = isset($counts_alumnos[$negocio['id']]) ? (int)$counts_alumnos[$negocio['id']] : 0;
            $compList = array_values(array_filter($todos_comprobantes, function($c) use ($negocio) {
                return $c['id_negocio'] == $negocio['id'];
            }));

            if (!empty($negocio['comprobante'])) {
                $found = false;
                foreach ($compList as $c) {
                    if ($c['archivo_path'] === $negocio['comprobante'] || basename($c['archivo_path']) === basename($negocio['comprobante'])) {
                        $found = true;
                        break;
                    }
                }
                if (!$found) {
                    $filename = basename($negocio['comprobante']);
                    array_unshift($compList, [
                        'id' => 'legacy_' . $negocio['id'],
                        'id_negocio' => (int)$negocio['id'],
                        'monto' => 0.00,
                        'plan' => $negocio['plan'] ?? 'Básico',
                        'archivo_path' => $negocio['comprobante'],
                        'nombre_archivo' => $filename,
                        'fecha_pago' => $negocio['fecha_subida_comprobante'] ?? $negocio['ultimo_pago'] ?? date('Y-m-d H:i:s'),
                        'estado' => $negocio['estado_pago'] === 'pendiente_revision' ? 'pendiente' : 'aprobado',
                        'notas' => 'Comprobante subido por cliente'
                    ]);
                }
            }
            $negocio['comprobantes'] = $compList;

            // Estadísticas comerciales y financieras acumuladas del cliente (excluyendo comprobantes rechazados)
            $totalAbonado = 0.0;
            $fechasPagos = [];
            $pagosValidosCount = 0;
            foreach ($compList as $comp) {
                if (($comp['estado'] ?? '') === 'rechazado') continue;
                $pagosValidosCount++;
                if (!empty($comp['monto']) && is_numeric($comp['monto'])) {
                    $totalAbonado += floatval($comp['monto']);
                }
                if (!empty($comp['fecha_pago'])) {
                    $fechasPagos[] = $comp['fecha_pago'];
                }
            }
            $negocio['total_pagado'] = $totalAbonado;
            $negocio['pagos_count'] = $pagosValidosCount;
            $negocio['fecha_primer_pago'] = !empty($fechasPagos) ? min($fechasPagos) : null;
            $negocio['fecha_ultimo_pago'] = !empty($fechasPagos) ? max($fechasPagos) : ($negocio['fecha_subida_comprobante'] ?? $negocio['ultimo_pago'] ?? null);

            // Antigüedad en días desde la fecha de alta
            $fAltaTs = !empty($negocio['fecha_alta']) ? strtotime($negocio['fecha_alta']) : time();
            $negocio['antiguedad_dias'] = max(0, floor((time() - $fAltaTs) / 86400));
        }

        // Asegurar columnas de alumnos y descuentos progresivos del Plan Premium
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN alumnos_incluidos_premium INT NOT NULL DEFAULT 100"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN precio_alumno_extra_premium DECIMAL(10,2) NOT NULL DEFAULT 1000"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_100_200 INT NOT NULL DEFAULT 20"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_300_400 INT NOT NULL DEFAULT 30"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_400_500 INT NOT NULL DEFAULT 40"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_500_600 INT NOT NULL DEFAULT 50"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_alias VARCHAR(120) NOT NULL DEFAULT 'valentina.ochoa'"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_titular VARCHAR(160) NOT NULL DEFAULT 'Ochoa Olguin Valentina'"); } catch(Exception $ex) {}
        try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_cbu VARCHAR(60) DEFAULT ''"); } catch(Exception $ex) {}

        // Obtener la configuración global
        $stmtConfig = $pdo->query("SELECT precio_basico, precio_intermedio, precio_premium, descuento_porcentaje, descuento_hasta, COALESCE(dias_prueba_defecto, 30) AS dias_prueba_defecto, COALESCE(alumnos_incluidos_premium, 100) AS alumnos_incluidos_premium, COALESCE(precio_alumno_extra_premium, 1000) AS precio_alumno_extra_premium, COALESCE(prem_desc_100_200, 20) AS prem_desc_100_200, COALESCE(prem_desc_300_400, 30) AS prem_desc_300_400, COALESCE(prem_desc_400_500, 40) AS prem_desc_400_500, COALESCE(prem_desc_500_600, 50) AS prem_desc_500_600, COALESCE(NULLIF(TRIM(pago_alias), ''), 'valentina.ochoa') AS pago_alias, COALESCE(NULLIF(TRIM(pago_titular), ''), 'Ochoa Olguin Valentina') AS pago_titular, COALESCE(TRIM(pago_cbu), '') AS pago_cbu FROM configuracion_global WHERE id = 1");
        $config_global = $stmtConfig ? $stmtConfig->fetch(PDO::FETCH_ASSOC) : null;
        if (!$config_global) {
            $config_global = [
                'precio_basico' => 8889, 'precio_intermedio' => 11111, 'precio_premium' => 35000,
                'alumnos_incluidos_premium' => 100, 'precio_alumno_extra_premium' => 1000,
                'prem_desc_100_200' => 20, 'prem_desc_300_400' => 30, 'prem_desc_400_500' => 40, 'prem_desc_500_600' => 50,
                'descuento_porcentaje' => 10, 'descuento_hasta' => null, 'dias_prueba_defecto' => 30,
                'pago_alias' => 'valentina.ochoa', 'pago_titular' => 'Ochoa Olguin Valentina', 'pago_cbu' => ''
            ];
        } else {
            if (!empty($config_global['descuento_hasta'])) {
                $expTime = strtotime($config_global['descuento_hasta']);
                if ($expTime && $expTime < time()) {
                    $config_global['descuento_expirado'] = true;
                }
            }
        }
        
        // Auto-limpieza: Purga automática de reportes resueltos o eliminados hace más de 30 días
        try {
            $pdo->exec("DELETE FROM reportes_error WHERE estado = 'resuelto' AND (fecha_resuelto < NOW() - INTERVAL 30 DAY OR (fecha_resuelto IS NULL AND fecha < NOW() - INTERVAL 30 DAY))");
            $pdo->exec("DELETE FROM reportes_error WHERE estado = 'eliminado' AND (fecha_eliminado < NOW() - INTERVAL 30 DAY OR (fecha_eliminado IS NULL AND fecha < NOW() - INTERVAL 30 DAY))");
        } catch (Exception $eClean) {}

        // Auto-sincronización: Marcar leídas las notificaciones correspondientes a reportes ya resueltos o eliminados
        try {
            $pdo->exec("UPDATE notificaciones_admin na 
                        INNER JOIN reportes_error r ON (na.id_reporte = r.id OR (na.mensaje IS NOT NULL AND na.mensaje != '' AND na.mensaje = r.descripcion)) 
                        SET na.leida = 1 
                        WHERE r.estado IN ('resuelto', 'eliminado') AND (na.leida = 0 OR na.leida IS NULL)");
        } catch (Exception $eSync) {}

        // Obtener reportes de error para el SuperAdmin (Pendientes y Resueltos recientes)
        $notifs_admin = [];
        try {
            $stmtNotifs = $pdo->query("
                SELECT r.id, r.id_negocio, COALESCE(r.nombre_negocio, n.nombre_fantasia) AS nombre_negocio, n.nombre_fantasia,
                       r.id_usuario,
                       COALESCE(NULLIF(TRIM(r.nombre_usuario), ''), u.nombre_completo) AS nombre_usuario,
                       COALESCE(NULLIF(TRIM(r.email_usuario), ''), u.email) AS email_usuario,
                       COALESCE(r.rol_usuario, 'dueño') AS rol_usuario, r.tipo, COALESCE(r.modulo, 'General') AS segmento,
                       r.descripcion AS mensaje, COALESCE(r.estado, 'pendiente') AS estado, r.fecha, r.fecha_resuelto
                FROM reportes_error r
                LEFT JOIN negocios n ON r.id_negocio = n.id
                LEFT JOIN personal_negocio pn ON (n.id = pn.id_negocio AND pn.rol_en_local = 'admin')
                LEFT JOIN usuarios u ON (r.id_usuario = u.id OR pn.id_usuario = u.id)
                WHERE r.estado != 'eliminado'
                ORDER BY r.fecha DESC LIMIT 100
            ");
            $notifs_admin = $stmtNotifs ? $stmtNotifs->fetchAll(PDO::FETCH_ASSOC) : [];

            // Notificaciones adicionales de notificaciones_admin
            $stmtExtra = $pdo->query("
                SELECT na.id, na.id_negocio, COALESCE(na.nombre_negocio, n.nombre_fantasia) AS nombre_negocio, n.nombre_fantasia,
                       na.id_usuario,
                       COALESCE(NULLIF(TRIM(na.nombre_usuario), ''), u.nombre_completo) AS nombre_usuario,
                       COALESCE(NULLIF(TRIM(na.email_usuario), ''), u.email) AS email_usuario,
                       COALESCE(na.rol_usuario, 'dueño') AS rol_usuario,
                       'Reporte de Error' AS tipo, na.segmento, na.mensaje, 'pendiente' AS estado, na.fecha
                FROM notificaciones_admin na
                LEFT JOIN negocios n ON na.id_negocio = n.id
                LEFT JOIN personal_negocio pn ON (n.id = pn.id_negocio AND pn.rol_en_local = 'admin')
                LEFT JOIN usuarios u ON (na.id_usuario = u.id OR pn.id_usuario = u.id)
                LEFT JOIN reportes_error r ON (na.id_reporte = r.id OR (na.mensaje IS NOT NULL AND na.mensaje != '' AND na.mensaje = r.descripcion))
                WHERE (na.leida = 0 OR na.leida IS NULL)
                  AND (r.estado IS NULL OR r.estado = 'pendiente')
                  AND (na.segmento LIKE '%Error%' OR na.segmento LIKE '%Bug%' OR na.segmento LIKE '%Incidencia%')
                  AND na.segmento NOT LIKE '%Nuevo Profesional%'
                  AND na.segmento NOT LIKE '%Seguridad%'
                  AND na.segmento NOT LIKE '%Enlace Web%'
                ORDER BY na.fecha DESC LIMIT 50
            ");
            $extras = $stmtExtra ? $stmtExtra->fetchAll(PDO::FETCH_ASSOC) : [];
            foreach ($extras as $ex) {
                $ex['segmento'] = trim(preg_replace('/^(Reporte de Error:|Sugerencia \/ Mejora:|Solicitud de Ampliación:)\s*/i', '', $ex['segmento']));
                if (empty($ex['segmento'])) $ex['segmento'] = 'General';

                $exists = false;
                foreach ($notifs_admin as $r) {
                    if (trim($r['mensaje']) === trim($ex['mensaje'])) {
                        $exists = true;
                        break;
                    }
                }
                if (!$exists) {
                    $notifs_admin[] = $ex;
                }
            }

            foreach ($notifs_admin as &$rClean) {
                if (!empty($rClean['segmento'])) {
                    $rClean['segmento'] = trim(preg_replace('/^(Reporte de Error:|Sugerencia \/ Mejora:|Solicitud de Ampliación:)\s*/i', '', $rClean['segmento']));
                    if (empty($rClean['segmento'])) $rClean['segmento'] = 'General';
                }
            }
            unset($rClean);
        } catch (Exception $eN) {}

        // Obtener historial de cambios de negocios
        $historial_cambios = [];
        try {
            // Auto-backfill si historial_cambios_negocio está vacío
            try {
                $checkH = $pdo->query("SELECT COUNT(*) FROM historial_cambios_negocio LIMIT 1");
                $countH = $checkH ? (int)$checkH->fetchColumn() : 0;
                if ($countH === 0) {
                    $stmtBackfill = $pdo->query("
                        SELECT id_negocio, segmento, mensaje, fecha 
                        FROM notificaciones_admin 
                        WHERE id_negocio IS NOT NULL AND id_negocio > 0 
                          AND (segmento LIKE '%Plan%' OR segmento LIKE '%Ampliaci%' OR mensaje LIKE '%plan%' OR mensaje LIKE '%cupo%')
                        ORDER BY fecha ASC
                    ");
                    $rowsBf = $stmtBackfill ? $stmtBackfill->fetchAll(PDO::FETCH_ASSOC) : [];
                    foreach ($rowsBf as $rb) {
                        $tEvent = (stripos($rb['segmento'], 'ampliaci') !== false || stripos($rb['mensaje'], 'cupo') !== false) ? 'ampliacion_personal' : 'cambio_plan';
                        $pdo->prepare("INSERT INTO historial_cambios_negocio (id_negocio, tipo_evento, detalle, origen, fecha) VALUES (?, ?, ?, 'cliente', ?)")
                            ->execute([$rb['id_negocio'], $tEvent, $rb['mensaje'], $rb['fecha']]);
                    }
                }
            } catch(Throwable $eBf) {}

            $stmtHist = $pdo->query("SELECT * FROM historial_cambios_negocio ORDER BY fecha DESC");
            $historial_cambios = $stmtHist ? $stmtHist->fetchAll(PDO::FETCH_ASSOC) : [];
        } catch(Throwable $eHistQ) {}

        foreach ($negocios as &$negocio) {
            $hList = array_values(array_filter($historial_cambios, function($h) use ($negocio) {
                return $h['id_negocio'] == $negocio['id'];
            }));

            // Si no tiene registros previos en historial pero tiene fecha_alta, generar el evento inicial de registro
            if (empty($hList) && !empty($negocio['fecha_alta'])) {
                $hList[] = [
                    'id' => 'alta_' . $negocio['id'],
                    'id_negocio' => (int)$negocio['id'],
                    'tipo_evento' => 'alta_negocio',
                    'tipo' => 'alta_negocio',
                    'valor_anterior' => null,
                    'valor_nuevo' => $negocio['plan'] ?? 'Básico',
                    'plan_anterior' => null,
                    'plan_nuevo' => $negocio['plan'] ?? 'Básico',
                    'max_prof_anterior' => null,
                    'max_prof_nuevo' => $negocio['max_profesionales'] ?? 1,
                    'detalle' => 'Registro y alta inicial de la cuenta en Agendatina.',
                    'origen' => 'cliente',
                    'fecha' => $negocio['fecha_alta']
                ];
            }

            foreach ($hList as &$h) {
                $h['tipo'] = $h['tipo_evento'] ?? ($h['tipo'] ?? 'cambio_plan');
                $h['valor_anterior'] = $h['valor_anterior'] ?? ($h['plan_anterior'] ?? null);
                $h['valor_nuevo'] = $h['valor_nuevo'] ?? ($h['plan_nuevo'] ?? null);
                $h['plan_anterior'] = $h['valor_anterior'];
                $h['plan_nuevo'] = $h['valor_nuevo'];
                $h['max_prof_anterior'] = $h['valor_anterior'];
                $h['max_prof_nuevo'] = $h['valor_nuevo'];

                // Inferencia inteligente si faltan valores por registros de backfill
                if (empty($h['plan_nuevo']) && !empty($h['detalle'])) {
                    if (preg_match('/(?:cambi[oó]\s+(?:a\s+un\s+|al\s+)?plan|upgrade\s+al\s+plan)\s+([a-záéíóú]+)/i', $h['detalle'], $m)) {
                        $h['plan_nuevo'] = ucfirst(strtolower($m[1]));
                        if (empty($h['plan_anterior'])) {
                            $h['plan_anterior'] = ($h['plan_nuevo'] === 'Profesional') ? 'Básico' : (($h['plan_nuevo'] === 'Premium') ? 'Profesional' : 'Básico');
                        }
                    } elseif (preg_match('/(?:amplia[cr]\s+(?:el\s+)?cupo|solicitud\s+de\s+ampliaci[oó]n|excediendo\s+cupo)\s+(?:a\s+|de\s+)?(\d+)/i', $h['detalle'], $m)) {
                        $h['max_prof_nuevo'] = $m[1];
                        if (empty($h['max_prof_anterior'])) {
                            $h['max_prof_anterior'] = max(1, (int)$m[1] - 1);
                        }
                    }
                }
            }
            unset($h);

            $negocio['historial_cambios'] = $hList;
        }
        unset($negocio);
        
        // Obtener las notas internas más recientes
        $notas_recientes = [];
        try {
            $stmtNotas = $pdo->query("
                SELECT an.id, an.nota, COALESCE(an.fecha, an.fecha_actualizacion) AS fecha_actualizacion, n.nombre_fantasia, n.id AS id_negocio
                FROM admin_notas an
                LEFT JOIN negocios n ON an.id_negocio = n.id
                WHERE an.nota IS NOT NULL AND TRIM(an.nota) != '' AND (an.estado IS NULL OR an.estado != 'eliminado')
                ORDER BY COALESCE(an.fecha, an.fecha_actualizacion) DESC LIMIT 10
            ");
            $notas_recientes = $stmtNotas ? $stmtNotas->fetchAll(PDO::FETCH_ASSOC) : [];
        } catch (Exception $eNotas) {}
        // Obtener la lista de códigos de descuento
        $stmtCodigos = $pdo->query("SELECT * FROM codigos_descuento ORDER BY fecha_creacion DESC");
        $codigos_descuento = $stmtCodigos ? $stmtCodigos->fetchAll(PDO::FETCH_ASSOC) : [];

        if (ob_get_length()) ob_clean();
        echo json_encode([
            'success' => true, 
            'data' => $negocios, 
            'negocios' => $negocios, 
            'notificaciones' => $notifs_admin, 
            'historial_cambios' => $historial_cambios,
            'notas_recientes' => $notas_recientes, 
            'config_global' => $config_global,
            'codigos_descuento' => $codigos_descuento
        ]);
    } catch (PDOException $e) {
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => false, 'error' => 'Error BD: ' . $e->getMessage()]);
    }
} 
// =========================================================================
// CREAR NUEVO CLIENTE Y NEGOCIO (MÉTODO POST)
// =========================================================================
elseif ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true);
    $data = is_array($jsonData) ? $jsonData : $_POST;

    if (!empty($_GET)) {
        $data = array_merge($_GET, $data);
    }

    $action = trim($data['action'] ?? '');
    $id_neg = (int)($data['id'] ?? $data['id_negocio'] ?? 0);
    $nuevo_estado = trim($data['estado_pago'] ?? $data['estado'] ?? '');

    // Acción Rechazar Comprobante de Pago con motivo obligatorio
    if ($action === 'rechazar_comprobante') {
        $motivo = trim((string)($data['motivo'] ?? ''));
        $compIdRech = isset($data['comprobante_id']) ? (int)$data['comprobante_id'] : 0;

        if ($id_neg <= 0) {
            echo json_encode(['success' => false, 'error' => 'Negocio inválido.']);
            exit;
        }
        if ($motivo === '') {
            echo json_encode(['success' => false, 'error' => 'Debés indicar el motivo del rechazo del comprobante.']);
            exit;
        }

        try {
            try { $pdo->query("SELECT motivo_rechazo FROM comprobantes_pago LIMIT 1"); }
            catch (Throwable $eCol1) { try { $pdo->exec("ALTER TABLE comprobantes_pago ADD COLUMN motivo_rechazo TEXT DEFAULT NULL"); } catch (Throwable $eCol1b) {} }
            try { $pdo->query("SELECT motivo_rechazo_pago FROM negocios LIMIT 1"); }
            catch (Throwable $eCol2) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN motivo_rechazo_pago TEXT DEFAULT NULL"); } catch (Throwable $eCol2b) {} }

            if ($compIdRech > 0) {
                $pdo->prepare("UPDATE comprobantes_pago SET estado = 'rechazado', motivo_rechazo = ? WHERE id = ? AND id_negocio = ?")
                    ->execute([$motivo, $compIdRech, $id_neg]);
            } else {
                $pdo->prepare("UPDATE comprobantes_pago SET estado = 'rechazado', motivo_rechazo = ? WHERE id_negocio = ? AND estado IN ('pendiente', 'pendiente_revision')")
                    ->execute([$motivo, $id_neg]);
            }

            $pdo->prepare("UPDATE negocios SET estado_pago = 'rechazado', motivo_rechazo_pago = ? WHERE id = ?")
                ->execute([$motivo, $id_neg]);

            try {
                $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje, fecha) VALUES (?, ?, ?, NOW())")
                    ->execute([
                        $id_neg,
                        '❌ Comprobante de Pago Rechazado',
                        "Tu comprobante de pago fue rechazado. Motivo: {$motivo}. Por favor, volvé a subir un comprobante válido desde tu Perfil."
                    ]);
            } catch (Throwable $eNotifRech) {}

            echo json_encode(['success' => true, 'message' => 'Comprobante rechazado y negocio notificado correctamente.']);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => 'Error al rechazar comprobante: ' . $e->getMessage()]);
        }
        exit;
    }

    // Acción Cambiar Estado (Dar de baja / Reactivar / Suspender negocio)
    if ($action === 'cambiar_estado' || $action === 'update_status' || $action === 'dar_baja' || $action === 'baja' || $action === 'desactivar' || $action === 'suspender' || ($id_neg > 0 && !empty($nuevo_estado) && empty($data['nombre_completo']))) {
        if ($id_neg > 0 && !empty($nuevo_estado)) {
            try {
                // Auto-migración: asegurar que la columna fecha_eliminado exista en la tabla negocios
                try { $pdo->query("SELECT fecha_eliminado FROM negocios LIMIT 1"); } 
                catch (Throwable $exCol) { 
                    try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_eliminado DATETIME DEFAULT NULL"); } catch (Throwable $e2) {} 
                }

                if ($nuevo_estado === 'eliminado' || $nuevo_estado === 'suspendido') {
                    $stmt = $pdo->prepare("UPDATE negocios SET estado_pago = ?, fecha_eliminado = NOW() WHERE id = ?");
                    $stmt->execute([$nuevo_estado, $id_neg]);
                } elseif ($nuevo_estado === 'activo' || $nuevo_estado === 'pagado') {
                    try { $pdo->query("SELECT motivo_rechazo_pago FROM negocios LIMIT 1"); }
                    catch (Throwable $eColMr) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN motivo_rechazo_pago TEXT DEFAULT NULL"); } catch (Throwable $eColMr2) {} }
                    $compIdApr = isset($data['comprobante_id']) ? (int)$data['comprobante_id'] : 0;
                    $fechaUltimoPagoReal = resolveFechaUltimoComprobante($pdo, (int)$id_neg, $compIdApr);
                    $stmt = $pdo->prepare("UPDATE negocios SET estado_pago = ?, fecha_eliminado = NULL, ultimo_pago = ?, motivo_rechazo_pago = NULL WHERE id = ?");
                    $stmt->execute([$nuevo_estado, $fechaUltimoPagoReal, $id_neg]);
                    try {
                        if ($compIdApr > 0) {
                            $pdo->prepare("UPDATE comprobantes_pago SET estado = 'aprobado' WHERE id = ? AND id_negocio = ?")->execute([$compIdApr, $id_neg]);
                        } else {
                            $pdo->prepare("UPDATE comprobantes_pago SET estado = 'aprobado' WHERE id_negocio = ? AND estado IN ('pendiente', 'pendiente_revision')")->execute([$id_neg]);
                        }
                    } catch (Throwable $eCompApr) {}
                } else {
                    $stmt = $pdo->prepare("UPDATE negocios SET estado_pago = ?, fecha_eliminado = NULL WHERE id = ?");
                    $stmt->execute([$nuevo_estado, $id_neg]);
                }
                echo json_encode(['success' => true, 'message' => 'Estado del negocio actualizado correctamente.']);
            } catch (Exception $e) {
                echo json_encode(['success' => false, 'error' => 'Error al cambiar el estado: ' . $e->getMessage()]);
            }
            exit;
        } else {
            echo json_encode(['success' => false, 'error' => 'ID de negocio o estado no válido.']);
            exit;
        }
    }

    // Acciones Globales del SuperAdmin (Mover ARRIBA de las validaciones de nuevo cliente)
    if (isset($data['action']) && $data['action'] === 'send_notification') {
        $titulo = trim($data['titulo'] ?? '');
        $mensaje = trim($data['mensaje'] ?? '');
        $id_neg = !empty($data['id_negocio']) ? $data['id_negocio'] : null; // Si es null, va a TODOS
        if (!$titulo || !$mensaje) {
            echo json_encode(['success' => false, 'error' => 'El título y mensaje son obligatorios.']);
            exit;
        }
        $pdo->prepare("INSERT INTO notificaciones (id_negocio, titulo, mensaje) VALUES (?, ?, ?)")->execute([$id_neg, $titulo, $mensaje]);
        echo json_encode(['success' => true]);
        exit;
    }

    $nombre_completo = trim($data['nombre_completo'] ?? '');
    $email = filter_var(trim($data['email'] ?? ''), FILTER_SANITIZE_EMAIL);
    $password = trim($data['password'] ?? '');
    $nombre_fantasia = trim($data['nombre_fantasia'] ?? '');
    $rutaRaw = $data['ruta'] ?? $data['subdominio'] ?? ''; // Compatibilidad con variables previas
    $ruta = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($rutaRaw))); // Sanitizar URL
    $plan = trim($data['plan'] ?? 'Basico');
    $max_profesionales = (int)($data['max_profesionales'] ?? 1);
    $estado_pago = trim($data['estado_pago'] ?? 'prueba');

    if (!$nombre_completo || !$email || !$password || !$nombre_fantasia || !$ruta) {
        echo json_encode(['success' => false, 'error' => 'Por favor completa todos los campos obligatorios.']);
        exit;
    }
    
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode(['success' => false, 'error' => 'El formato del correo electrónico no es válido.']);
        exit;
    }
    
    if (strlen($password) < 6 || strlen($password) > 14) {
        echo json_encode(['success' => false, 'error' => 'La contraseña debe tener entre 6 y 14 caracteres.']);
        exit;
    }

    try {
        $pdo->beginTransaction();

        // 1. CREAR O RECUPERAR USUARIO
        $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE email = :email LIMIT 1");
        $stmt->execute(['email' => $email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            $id_usuario = $user['id']; // El usuario ya existe, simplemente lo reutilizamos
            
            // Actualizamos la contraseña para asegurarnos de que la nueva ingresada sea válida
            if (!empty($password)) {
                $stmtPass = $pdo->prepare("UPDATE usuarios SET password = :pass WHERE id = :id");
                $stmtPass->execute(['pass' => password_hash($password, PASSWORD_DEFAULT), 'id' => $id_usuario]);
            }

            // Prevenir que el mismo usuario registre dos negocios con el mismo nombre
            $stmtCheckDuplicado = $pdo->prepare("
                SELECT n.id 
                FROM negocios n
                INNER JOIN personal_negocio pn ON n.id = pn.id_negocio
                WHERE pn.id_usuario = :id_usuario AND n.nombre_fantasia = :fantasia
                LIMIT 1
            ");
            $stmtCheckDuplicado->execute(['id_usuario' => $id_usuario, 'fantasia' => $nombre_fantasia]);
            if ($stmtCheckDuplicado->fetch()) {
                throw new Exception("El usuario con el email '$email' ya tiene un negocio registrado con el nombre '$nombre_fantasia'.");
            }
        } else {
            // Evaluamos compatibilidad por si se exige 'username' en tablas viejas
            try { $pdo->query("SELECT username FROM usuarios LIMIT 1"); $has_username = true; } 
            catch(Exception $e) { $has_username = false; }

            if ($has_username) {
                $username = explode('@', $email)[0] . rand(100, 999);
                $stmt = $pdo->prepare("INSERT INTO usuarios (nombre_completo, username, email, password, role, fecha_creacion) VALUES (:nombre, :username, :email, :password, 'admin', NOW())");
                $stmt->execute(['nombre' => $nombre_completo, 'username' => $username, 'email' => $email, 'password' => password_hash($password, PASSWORD_DEFAULT)]);
            } else {
                $stmt = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password) VALUES (:nombre, :email, :password)");
                $stmt->execute(['nombre' => $nombre_completo, 'email' => $email, 'password' => password_hash($password, PASSWORD_DEFAULT)]);
            }
            $id_usuario = $pdo->lastInsertId();
        }

        // 2. CREAR NEGOCIO
        // Verificamos en ambas columnas (ruta o subdominio) por compatibilidad con datos residuales
        try {
            $pdo->query("SELECT subdominio FROM negocios LIMIT 1");
            $stmt = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :ruta OR subdominio = :ruta LIMIT 1");
        } catch (Exception $e) {
            $stmt = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :ruta LIMIT 1");
        }
        
        $stmt->execute(['ruta' => $ruta]);
        if ($stmt->fetch()) {
            throw new Exception("El enlace '$ruta' ya está en uso. Si lo eliminaste recientemente, comprueba que se haya borrado correctamente.");
        }
        
        $stmt = $pdo->prepare("INSERT INTO negocios (nombre_fantasia, ruta, plan, max_profesionales, estado_pago) VALUES (:fantasia, :ruta, :plan, :max_profesionales, :estado_pago)");
        $stmt->execute([
            'fantasia' => $nombre_fantasia,
            'ruta' => $ruta,
            'plan' => $plan,
            'max_profesionales' => $max_profesionales,
            'estado_pago' => $estado_pago
        ]);
        $id_negocio = $pdo->lastInsertId();

        // 3. VINCULAR USUARIO COMO ADMIN
        $stmt = $pdo->prepare("INSERT INTO personal_negocio (id_negocio, id_usuario, rol_en_local) VALUES (:id_negocio, :id_usuario, 'admin')");
        $stmt->execute(['id_negocio' => $id_negocio, 'id_usuario' => $id_usuario]);

        // 4. CREAR SERVICIO Y PROFESIONAL POR DEFECTO
        try {
            // Asumimos que la tabla 'servicios' ya existe con estas columnas.
            $stmtServ = $pdo->prepare("INSERT INTO servicios (id_negocio, nombre_servicio, duracion_minutos, precio, profesional) VALUES (?, ?, ?, ?, ?)");
            $stmtServ->execute([$id_negocio, 'Servicio de Ejemplo', 30, 0, 'Profesional 1']);
        } catch (Exception $e) {
            // Ignorar si la tabla servicios no existe o falla, no es crítico para la creación del negocio.
            error_log("No se pudo crear servicio por defecto para negocio $id_negocio: " . $e->getMessage());
        }

        if ($pdo->inTransaction()) {
            $pdo->commit();
        }
        echo json_encode(['success' => true]);

    } catch (Exception $e) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        echo json_encode(['success' => false, 'error' => $e->getMessage()]);
    }
}
// =========================================================================
// ACTUALIZAR PLAN Y ESTADO DE UN NEGOCIO (MÉTODO PUT)
// =========================================================================
elseif ($method === 'PUT') {
    $rawInput = file_get_contents('php://input');
    $jsonData = json_decode($rawInput, true);
    $data = is_array($jsonData) ? $jsonData : $_POST;
    if (!empty($_GET)) {
        $data = array_merge($_GET, $data);
    }
    $action = trim($data['action'] ?? '');
    
    if ($action === 'create_discount_code') {
        try {
            $codigoRaw = trim($data['codigo'] ?? '');
            $codigo = strtoupper(preg_replace('/[^a-zA-Z0-9_-]/', '', $codigoRaw));
            $pct = max(1, min(100, (int)($data['descuento_porcentaje'] ?? 10)));
            $desc = trim($data['descripcion'] ?? '');

            if (empty($codigo)) {
                echo json_encode(['success' => false, 'error' => 'Código de descuento inválido.']);
                exit;
            }

            $stmt = $pdo->prepare("INSERT INTO codigos_descuento (codigo, descuento_porcentaje, descripcion, activo) VALUES (?, ?, ?, 1)");
            $stmt->execute([$codigo, $pct, $desc]);
            echo json_encode(['success' => true]);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => 'El código ya existe o ocurrió un error: ' . $e->getMessage()]);
        }
        exit;
    }

    if ($action === 'toggle_discount_code') {
        try {
            $id = (int)($data['id'] ?? 0);
            $pdo->prepare("UPDATE codigos_descuento SET activo = IF(activo = 1, 0, 1) WHERE id = ?")->execute([$id]);
            echo json_encode(['success' => true]);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => $e->getMessage()]);
        }
        exit;
    }

    if ($action === 'delete_discount_code') {
        try {
            $id = (int)($data['id'] ?? 0);
            $pdo->prepare("DELETE FROM codigos_descuento WHERE id = ?")->execute([$id]);
            echo json_encode(['success' => true]);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => $e->getMessage()]);
        }
        exit;
    }

    if ($action === 'update_prices') {
        try {
            $basico = isset($data['precio_basico']) ? (float)$data['precio_basico'] : 8889;
            $intermedio = isset($data['precio_intermedio']) ? (float)$data['precio_intermedio'] : 11111;
            $premium = isset($data['precio_premium']) ? (float)$data['precio_premium'] : 35000;
            $descuento_porcentaje = isset($data['descuento_porcentaje']) ? (int)$data['descuento_porcentaje'] : 0;
            $descuento_hasta = !empty($data['descuento_hasta']) ? $data['descuento_hasta'] : null;
            $dias_prueba = isset($data['dias_prueba_defecto']) ? (int)$data['dias_prueba_defecto'] : 30;
            $alumnos_incluidos_premium = isset($data['alumnos_incluidos_premium']) ? max(10, (int)$data['alumnos_incluidos_premium']) : 100;
            $precio_alumno_extra_premium = isset($data['precio_alumno_extra_premium']) ? max(0, (float)$data['precio_alumno_extra_premium']) : 1000;
            $prem_desc_100_200 = isset($data['prem_desc_100_200']) ? min(50, max(0, (int)$data['prem_desc_100_200'])) : 20;
            $prem_desc_300_400 = isset($data['prem_desc_300_400']) ? min(50, max(0, (int)$data['prem_desc_300_400'])) : 30;
            $prem_desc_400_500 = isset($data['prem_desc_400_500']) ? min(50, max(0, (int)$data['prem_desc_400_500'])) : 40;
            $prem_desc_500_600 = isset($data['prem_desc_500_600']) ? min(50, max(0, (int)$data['prem_desc_500_600'])) : 50;
            $pago_alias = isset($data['pago_alias']) && trim((string)$data['pago_alias']) !== '' ? substr(trim((string)$data['pago_alias']), 0, 120) : 'valentina.ochoa';
            $pago_titular = isset($data['pago_titular']) && trim((string)$data['pago_titular']) !== '' ? substr(trim((string)$data['pago_titular']), 0, 160) : 'Ochoa Olguin Valentina';
            $pago_cbu = isset($data['pago_cbu']) ? substr(trim((string)$data['pago_cbu']), 0, 60) : '';
            
            // Asegurar columnas
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN dias_prueba_defecto INT NOT NULL DEFAULT 30"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN alumnos_incluidos_premium INT NOT NULL DEFAULT 100"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN precio_alumno_extra_premium DECIMAL(10,2) NOT NULL DEFAULT 1000"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_100_200 INT NOT NULL DEFAULT 20"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_300_400 INT NOT NULL DEFAULT 30"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_400_500 INT NOT NULL DEFAULT 40"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN prem_desc_500_600 INT NOT NULL DEFAULT 50"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_alias VARCHAR(120) NOT NULL DEFAULT 'valentina.ochoa'"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_titular VARCHAR(160) NOT NULL DEFAULT 'Ochoa Olguin Valentina'"); } catch(Exception $ex) {}
            try { $pdo->exec("ALTER TABLE configuracion_global ADD COLUMN pago_cbu VARCHAR(60) DEFAULT ''"); } catch(Exception $ex) {}

            $stmt = $pdo->prepare("UPDATE configuracion_global SET precio_basico = ?, precio_intermedio = ?, precio_premium = ?, descuento_porcentaje = ?, descuento_hasta = ?, dias_prueba_defecto = ?, alumnos_incluidos_premium = ?, precio_alumno_extra_premium = ?, prem_desc_100_200 = ?, prem_desc_300_400 = ?, prem_desc_400_500 = ?, prem_desc_500_600 = ?, pago_alias = ?, pago_titular = ?, pago_cbu = ? WHERE id = 1");
            $stmt->execute([$basico, $intermedio, $premium, $descuento_porcentaje, $descuento_hasta, $dias_prueba, $alumnos_incluidos_premium, $precio_alumno_extra_premium, $prem_desc_100_200, $prem_desc_300_400, $prem_desc_400_500, $prem_desc_500_600, $pago_alias, $pago_titular, $pago_cbu]);
            
            if ($stmt->rowCount() === 0) {
                $check = $pdo->query("SELECT id FROM configuracion_global WHERE id = 1")->fetch();
                if (!$check) {
                    $pdo->prepare("INSERT INTO configuracion_global (id, precio_basico, precio_intermedio, precio_premium, descuento_porcentaje, descuento_hasta, dias_prueba_defecto, alumnos_incluidos_premium, precio_alumno_extra_premium, prem_desc_100_200, prem_desc_300_400, prem_desc_400_500, prem_desc_500_600, pago_alias, pago_titular, pago_cbu) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                        ->execute([$basico, $intermedio, $premium, $descuento_porcentaje, $descuento_hasta, $dias_prueba, $alumnos_incluidos_premium, $precio_alumno_extra_premium, $prem_desc_100_200, $prem_desc_300_400, $prem_desc_400_500, $prem_desc_500_600, $pago_alias, $pago_titular, $pago_cbu]);
                }
            }

            echo json_encode(['success' => true]);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => 'Error al actualizar precios: ' . $e->getMessage()]);
        }
        exit;
    }

    $id_negocio = $data['id_negocio'] ?? null;
    $plan = $data['plan'] ?? null;
    $max_profesionales = isset($data['max_profesionales']) ? (int)$data['max_profesionales'] : null;
    $estado_pago = $data['estado_pago'] ?? null;
    $fecha_alta = !empty($data['fecha_alta']) ? trim($data['fecha_alta']) : null;
    $descuento_aplicado_pct = isset($data['descuento_aplicado_pct']) ? max(0, min(100, (int)$data['descuento_aplicado_pct'])) : null;
    $precio_pactado = isset($data['precio_pactado']) ? (float)$data['precio_pactado'] : null;
    $motivo_rechazo = trim($data['motivo_rechazo'] ?? '');
    $nota_interna = $data['nota_interna'] ?? null;

    if (!$id_negocio) {
        echo json_encode(['success' => false, 'error' => 'Falta el ID del negocio para la actualización.']);
        exit;
    }

    // =========================================================================
    // GUARDAR NOTA INTERNA (action: save_note o llamada directa para nota)
    // Se procesa de forma aislada sin transacciones DDL para prevenir 'There is no active transaction'
    // =========================================================================
    if ($action === 'save_note' || (isset($data['nota_interna']) && empty($action) && !isset($data['plan']) && !isset($data['estado_pago']) && !isset($data['max_profesionales']) && !isset($data['nombre_completo']))) {
        try {
            $notaText = trim($nota_interna ?? '');
            if ($notaText !== '') {
                $stmt = $pdo->prepare(
                    "INSERT INTO admin_notas (id_negocio, nota, fecha, estado) VALUES (:id_negocio, :nota, NOW(), 'activo')"
                );
                $stmt->execute(['id_negocio' => $id_negocio, 'nota' => $notaText]);
            } else {
                // Si la nota se envía vacía, se marcan como eliminadas las notas anteriores para limpiar el campo
                $stmt = $pdo->prepare(
                    "UPDATE admin_notas SET estado = 'eliminado', fecha_eliminado = NOW() WHERE id_negocio = :id_negocio AND (estado IS NULL OR estado != 'eliminado')"
                );
                $stmt->execute(['id_negocio' => $id_negocio]);
            }
            echo json_encode(['success' => true, 'message' => 'Nota interna guardada con éxito.']);
        } catch (Throwable $eNota) {
            echo json_encode(['success' => false, 'error' => 'Error al guardar la nota: ' . $eNota->getMessage()]);
        }
        exit;
    }

    // Si vamos a rechazar, obtenemos los datos del usuario para notificarle por email
    $userInfo = null;
    if ($action === 'rechazar_pago') {
        $stmtUser = $pdo->prepare("
            SELECT u.email, u.nombre_completo, n.nombre_fantasia
            FROM usuarios u
            JOIN personal_negocio pn ON u.id = pn.id_usuario
            JOIN negocios n ON pn.id_negocio = n.id
            WHERE pn.id_negocio = :id_negocio AND pn.rol_en_local = 'admin'
            LIMIT 1
        ");
        $stmtUser->execute(['id_negocio' => $id_negocio]);
        $userInfo = $stmtUser->fetch(PDO::FETCH_ASSOC);
    }

    try {
        $pdo->beginTransaction();

        if ($action === 'edit_client') {
            $nombre_completo = trim($data['nombre_completo'] ?? '');
            $email = filter_var(trim($data['email'] ?? ''), FILTER_SANITIZE_EMAIL);
            $nombre_fantasia = trim($data['nombre_fantasia'] ?? '');
            $ruta = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($data['ruta'] ?? '')));
            $password = trim($data['password'] ?? '');

            if (!$nombre_completo || !$email || !$nombre_fantasia || !$ruta) {
                throw new Exception('Faltan datos obligatorios (Nombre, Email, Negocio o Ruta).');
            }
            
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new Exception('El formato del correo electrónico no es válido.');
            }

            // Validar ruta única
            try {
                $pdo->query("SELECT subdominio FROM negocios LIMIT 1");
                $stmtCheck = $pdo->prepare("SELECT id FROM negocios WHERE (ruta = :ruta OR subdominio = :ruta) AND id != :id");
            } catch (Exception $e) {
                $stmtCheck = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :ruta AND id != :id");
            }
            
            $stmtCheck->execute(['ruta' => $ruta, 'id' => $id_negocio]);
            if ($stmtCheck->fetch()) {
                throw new Exception("El enlace '$ruta' ya está en uso por otro negocio.");
            }

            // Actualizar Negocio
            $sqlNegocio = "UPDATE negocios SET nombre_fantasia = :nf, ruta = :ruta";
            $paramsNegocio = ['nf' => $nombre_fantasia, 'ruta' => $ruta, 'id' => $id_negocio];
            if ($plan) { $sqlNegocio .= ", plan = :plan"; $paramsNegocio['plan'] = $plan; }
            if ($max_profesionales !== null) { $sqlNegocio .= ", max_profesionales = :max_profesionales"; $paramsNegocio['max_profesionales'] = $max_profesionales; }
            if ($estado_pago) { $sqlNegocio .= ", estado_pago = :estado_pago"; $paramsNegocio['estado_pago'] = $estado_pago; }
            $sqlNegocio .= " WHERE id = :id";
            $stmtNegocio = $pdo->prepare($sqlNegocio);
            $stmtNegocio->execute($paramsNegocio);

            // Buscar y actualizar Usuario Admin
            $stmtPn = $pdo->prepare("SELECT id_usuario FROM personal_negocio WHERE id_negocio = :id_negocio AND rol_en_local = 'admin' LIMIT 1");
            $stmtPn->execute(['id_negocio' => $id_negocio]);
            $pn = $stmtPn->fetch();

            if ($pn && !empty($pn['id_usuario'])) {
                $id_usuario = $pn['id_usuario'];

                // Validar email único
                $stmtCheckEmail = $pdo->prepare("SELECT id FROM usuarios WHERE email = :email AND id != :id");
                $stmtCheckEmail->execute(['email' => $email, 'id' => $id_usuario]);
                if ($stmtCheckEmail->fetch()) {
                    throw new Exception("El email '$email' ya está registrado en otra cuenta.");
                }

                if (!empty($password)) {
                    if (strlen($password) < 6 || strlen($password) > 14) {
                        throw new Exception("La nueva contraseña debe tener entre 6 y 14 caracteres.");
                    }
                    $hash = password_hash($password, PASSWORD_DEFAULT);
                    $stmtUser = $pdo->prepare("UPDATE usuarios SET nombre_completo = :nc, email = :email, password = :pass WHERE id = :id");
                    $stmtUser->execute(['nc' => $nombre_completo, 'email' => $email, 'pass' => $hash, 'id' => $id_usuario]);
                } else {
                    $stmtUser = $pdo->prepare("UPDATE usuarios SET nombre_completo = :nc, email = :email WHERE id = :id");
                    $stmtUser->execute(['nc' => $nombre_completo, 'email' => $email, 'id' => $id_usuario]);
                }
            }
        } else {
            $updates = [];
            $params = ['id' => $id_negocio];
            
            if ($action === 'registrar_pago') {
                $compIdReg = isset($data['comprobante_id']) ? (int)$data['comprobante_id'] : 0;
                $updates[] = "estado_pago = 'activo'";
                $updates[] = "ultimo_pago = :ultimo_pago_real";
                $params['ultimo_pago_real'] = resolveFechaUltimoComprobante($pdo, (int)$id_negocio, $compIdReg);
            } elseif ($action === 'rechazar_pago') {
                $updates[] = "estado_pago = 'suspendido'";
                $updates[] = "comprobante = NULL";
            } else {
                if ($plan !== null) {
                    $updates[] = "plan = :plan";
                    $params['plan'] = $plan;
                }
                if ($fecha_alta !== null) {
                    $updates[] = "fecha_alta = :fecha_alta";
                    $params['fecha_alta'] = strlen($fecha_alta) === 10 ? ($fecha_alta . ' 00:00:00') : $fecha_alta;
                }
                if ($max_profesionales !== null) {
                    $updates[] = "max_profesionales = :max_profesionales";
                    $params['max_profesionales'] = $max_profesionales;
                }
                if ($descuento_aplicado_pct !== null) {
                    $updates[] = "descuento_aplicado_pct = :descuento_aplicado_pct";
                    $params['descuento_aplicado_pct'] = $descuento_aplicado_pct;
                }
                if ($precio_pactado !== null) {
                    $updates[] = "precio_pactado = :precio_pactado";
                    $params['precio_pactado'] = $precio_pactado;
                }
                if (isset($data['descuento_por_prof_pct'])) {
                    $dppVal = max(0, min(100, (float)$data['descuento_por_prof_pct']));
                    $updates[] = "descuento_por_prof_pct = :descuento_por_prof_pct";
                    $params['descuento_por_prof_pct'] = $dppVal;
                }
                if (isset($data['nota_interna'])) {
                    $notaExtra = trim($data['nota_interna']);
                    if ($notaExtra !== '') {
                        $stmtNotaExtra = $pdo->prepare("INSERT INTO admin_notas (id_negocio, nota, fecha, estado) VALUES (:id_negocio, :nota, NOW(), 'activo')");
                        $stmtNotaExtra->execute(['id_negocio' => $id_negocio, 'nota' => $notaExtra]);
                    }
                }
                if ($estado_pago !== null) {
                    $updates[] = "estado_pago = :estado_pago";
                    $params['estado_pago'] = $estado_pago;
                    if ($estado_pago === 'activo' || $estado_pago === 'pagado') {
                        $compIdPut = isset($data['comprobante_id']) ? (int)$data['comprobante_id'] : 0;
                        $updates[] = "ultimo_pago = :ultimo_pago_real";
                        $params['ultimo_pago_real'] = resolveFechaUltimoComprobante($pdo, (int)$id_negocio, $compIdPut);
                    }
                }

                // Trazabilidad en historial_cambios_negocio
                try {
                    $stmtPrevBiz = $pdo->prepare("SELECT plan, max_profesionales FROM negocios WHERE id = ?");
                    $stmtPrevBiz->execute([$id_negocio]);
                    $prevBizRow = $stmtPrevBiz->fetch(PDO::FETCH_ASSOC);

                    if ($prevBizRow) {
                        if ($plan !== null && strcasecmp(trim($prevBizRow['plan'] ?? ''), trim($plan)) !== 0) {
                            $pdo->prepare("INSERT INTO historial_cambios_negocio (id_negocio, tipo_evento, valor_anterior, valor_nuevo, detalle, origen, fecha) VALUES (?, 'cambio_plan', ?, ?, 'Cambio de plan aplicado por SuperAdmin', 'superadmin', NOW())")
                                ->execute([$id_negocio, $prevBizRow['plan'] ?? 'Básico', $plan]);
                        }
                        if ($max_profesionales !== null && (int)($prevBizRow['max_profesionales'] ?? 1) !== (int)$max_profesionales) {
                            $tEv = ((int)$max_profesionales > (int)($prevBizRow['max_profesionales'] ?? 1)) ? 'ampliacion_personal' : 'disminucion_personal';
                            $detProf = ((int)$max_profesionales > (int)($prevBizRow['max_profesionales'] ?? 1)) ? 'Ampliación de cupo de personal por SuperAdmin' : 'Disminución de cupo de personal por SuperAdmin';
                            $pdo->prepare("INSERT INTO historial_cambios_negocio (id_negocio, tipo_evento, valor_anterior, valor_nuevo, detalle, origen, fecha) VALUES (?, ?, ?, ?, ?, 'superadmin', NOW())")
                                ->execute([$id_negocio, $tEv, (string)($prevBizRow['max_profesionales'] ?? 1), (string)$max_profesionales, $detProf]);
                        }
                    }
                } catch(Throwable $eHRec) {}
            }
            
            if (count($updates) > 0) {
                $sql = "UPDATE negocios SET " . implode(', ', $updates) . " WHERE id = :id";
                $stmt = $pdo->prepare($sql);
                $stmt->execute($params);
            }

            if (!empty($data['tipo_calendario'])) {
                $tipoCal = trim($data['tipo_calendario']);
                $stmtCw = $pdo->prepare("SELECT id FROM configuracion_web WHERE id_negocio = ? LIMIT 1");
                $stmtCw->execute([$id_negocio]);
                if ($stmtCw->fetch()) {
                    $pdo->prepare("UPDATE configuracion_web SET tipo_calendario = ? WHERE id_negocio = ?")->execute([$tipoCal, $id_negocio]);
                } else {
                    $pdo->prepare("INSERT INTO configuracion_web (id_negocio, tipo_calendario) VALUES (?, ?)")->execute([$id_negocio, $tipoCal]);
                }
            }

            if ($action === 'registrar_pago' || ($estado_pago === 'activo' || $estado_pago === 'pagado')) {
                try {
                    $pdo->prepare("UPDATE comprobantes_pago SET estado = 'aprobado' WHERE id_negocio = ? AND estado != 'aprobado'")->execute([$id_negocio]);
                } catch (Exception $eComp) {}
            }
        }

        if ($pdo->inTransaction()) {
            $pdo->commit();
        }

        // Enviar email de rechazo DESPUÉS de confirmar que la BD se actualizó
        if ($action === 'rechazar_pago' && $userInfo && !empty($userInfo['email'])) {
            try {
                $mail = new PHPMailer(true);
                $mail->isSMTP();
                $mail->Host       = 'localhost';
                $mail->SMTPAuth   = true;
                $mail->Username   = 'no-reply@agendatina.site';
                $mail->Password   = 'Tlqb*Er0kQ';
                $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
                $mail->Port       = 587;
                $mail->CharSet    = 'UTF-8';
                $mail->SMTPOptions = array('ssl' => array('verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true));

                $mail->setFrom('no-reply@agendatina.site', 'Agendatina Pagos');
                $mail->addAddress($userInfo['email']);
                $mail->isHTML(true);
                $mail->Subject = 'Problema con tu pago en Agendatina';
                
                $nombre = !empty($userInfo['nombre_completo']) ? explode(' ', $userInfo['nombre_completo'])[0] : 'Usuario';
                $nombreNegocio = $userInfo['nombre_fantasia'] ?? 'tu negocio';

                $motivoHtml = '';
                if (!empty($motivo_rechazo)) {
                    $motivoHtml = "<div style='background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 12px 16px; margin: 20px 0; border-radius: 6px;'>
                        <strong style='color: #991b1b; display: block; margin-bottom: 4px;'>Motivo del rechazo:</strong>
                        <span style='color: #b91c1c;'>" . nl2br(htmlspecialchars($motivo_rechazo)) . "</span>
                    </div>";
                }

                $mail->Body = "<div style='font-family: Arial, sans-serif; padding: 20px; background: #f8fafc; border-radius: 12px; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0;'>
                    <h2 style='color: #ef4444;'>Hola $nombre,</h2>
                    <p style='font-size: 16px; color: #475569;'>Te informamos que el último comprobante de pago que subiste para <strong>$nombreNegocio</strong> fue rechazado.</p>
                    $motivoHtml
                    <p style='font-size: 16px; color: #475569;'>Por este motivo, tu cuenta ha sido suspendida temporalmente. Para reactivarla, por favor, ingresa a tu panel de control y realiza el pago nuevamente subiendo un comprobante válido.</p>
                    <div style='text-align: center; margin: 35px 0;'><a href='https://agendatina.site/dashboard.html' style='background-color: #3b82f6; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;'>Ir a mi Panel</a></div>
                    <p style='font-size: 14px; color: #94a3b8;'>Si crees que esto es un error, por favor, contacta a soporte.</p>
                </div>";

                $mail->send();
            } catch (PHPMailerException $mailEx) {
                error_log("Error al enviar correo de rechazo de pago: " . $mail->ErrorInfo);
            }
        }

        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        echo json_encode(['success' => false, 'error' => 'Error al actualizar: ' . $e->getMessage()]);
    }
} 
// =========================================================================
// ELIMINAR UN NEGOCIO Y SUS DATOS (MÉTODO DELETE)
// =========================================================================
elseif ($method === 'DELETE') {
    // Eliminar profesional forzadamente desde el SuperAdmin
    if (isset($_GET['id_profesional'])) {
        $id_profesional = $_GET['id_profesional'];
        try {
            $stmtCheck = $pdo->prepare("SELECT id FROM personal_negocio WHERE id_usuario = ? AND rol_en_local = 'profesional'");
            $stmtCheck->execute([$id_profesional]);
            if ($stmtCheck->fetch()) {
                $pdo->prepare("DELETE FROM usuarios WHERE id = ?")->execute([$id_profesional]);
                $pdo->prepare("DELETE FROM personal_negocio WHERE id_usuario = ?")->execute([$id_profesional]);
                echo json_encode(['success' => true]);
            } else {
                echo json_encode(['success' => false, 'error' => 'Usuario profesional no encontrado.']);
            }
        } catch (Exception $e) { echo json_encode(['success' => false, 'error' => $e->getMessage()]); }
        exit;
    }

    $id_reporte = $_GET['id_reporte'] ?? null;
    if ($id_reporte) {
        try {
            $pdo->prepare("DELETE FROM notificaciones_admin WHERE id = ?")->execute([$id_reporte]);
            echo json_encode(['success' => true]);
        } catch (Exception $e) {
            echo json_encode(['success' => false, 'error' => 'Error al eliminar el reporte: ' . $e->getMessage()]);
        }
        exit;
    }

    $id_negocio = $_GET['id'] ?? null;
    
    if (!$id_negocio) {
        echo json_encode(['success' => false, 'error' => 'Falta el ID del negocio a eliminar.']);
        exit;
    }

    try {
        // Enviar el negocio a la Papelera General (Soft-Delete)
        $stmtNeg = $pdo->prepare("UPDATE negocios SET estado_pago = 'eliminado', fecha_eliminado = NOW() WHERE id = ?");
        $stmtNeg->execute([$id_negocio]);
        if ($stmtNeg->rowCount() === 0) throw new Exception("El negocio no existe o ya fue enviado a la papelera.");

        echo json_encode(['success' => true, 'message' => 'Negocio enviado a la Papelera General exitosamente.']);
    } catch (Exception $e) {
        echo json_encode(['success' => false, 'error' => 'Error al mover el negocio a la papelera: ' . $e->getMessage()]);
    }
} else {
    if (ob_get_length()) ob_clean();
    echo json_encode(['success' => false, 'error' => 'Método HTTP no permitido.']);
}
?>