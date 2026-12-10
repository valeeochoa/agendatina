<?php
ob_start();
ini_set('display_errors', 0);
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/conexion.php';

$sessionNegocioId = $_SESSION['id_negocio'] ?? null;
$sessionUserId = $_SESSION['user_id'] ?? null;
$sessionUserRole = $_SESSION['rol_en_local'] ?? null;
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    @session_write_close();
}

// =========================================================================
// Migraciones automáticas de columnas para configuracion_web (una sola vez por versión)
// =========================================================================
$_webMigFlag = sys_get_temp_dir() . '/agendatina_mig_web_' . (int)@filemtime(__FILE__) . '.flag';
if (!file_exists($_webMigFlag)) {
try { $pdo->query("SELECT color_fondo FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN color_fondo VARCHAR(20) DEFAULT '#ffffff'"); }

try { $pdo->query("SELECT color_secundario FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN color_secundario VARCHAR(20) DEFAULT '#FC8712'"); }

try { $pdo->query("SELECT color_primario_web FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN color_primario_web VARCHAR(20) DEFAULT '#D11149'"); }

try { $pdo->query("SELECT color_secundario_web FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN color_secundario_web VARCHAR(20) DEFAULT '#FC8712'"); }

try {
    $pdo->exec("UPDATE configuracion_web SET color_primario = '#d11149' WHERE color_primario IS NULL OR color_primario = ''");
    $pdo->exec("UPDATE configuracion_web SET color_secundario = '#fc8712' WHERE color_secundario IS NULL OR color_secundario = ''");
    $pdo->exec("UPDATE configuracion_web SET color_primario_web = '#d11149' WHERE color_primario_web IS NULL OR color_primario_web = ''");
    $pdo->exec("UPDATE configuracion_web SET color_secundario_web = '#fc8712' WHERE color_secundario_web IS NULL OR color_secundario_web = ''");
} catch(Exception $eColorDefaults) {}

try { $pdo->query("SELECT whatsapp_contacto FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN whatsapp_contacto VARCHAR(50) DEFAULT ''"); }

try { $pdo->query("SELECT instagram_url FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN instagram_url VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT colores_extra_json FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN colores_extra_json TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT ultimo_pago FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN ultimo_pago DATETIME DEFAULT NULL"); }

try { $pdo->query("SELECT estado_pago FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN estado_pago VARCHAR(50) DEFAULT 'prueba'"); }

try { $pdo->query("SELECT fecha_alta FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_alta DATETIME DEFAULT CURRENT_TIMESTAMP"); }

try { $pdo->query("SELECT plan FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN plan VARCHAR(50) DEFAULT 'Basico'"); }

try { $pdo->query("SELECT dias_prueba FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN dias_prueba INT DEFAULT 15"); }

try { $pdo->query("SELECT wpp_enviados_mes FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN wpp_enviados_mes INT DEFAULT 0"); }

try { $pdo->query("SELECT mes_wpp_contador FROM negocios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE negocios ADD COLUMN mes_wpp_contador VARCHAR(7) DEFAULT NULL"); }

try { $pdo->query("SELECT datos_transferencia FROM personal_negocio LIMIT 1"); }
catch(Exception $e) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN datos_transferencia TEXT DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT foto_profesional FROM servicios LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE servicios ADD COLUMN foto_profesional VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT hora_apertura FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN hora_apertura VARCHAR(5) DEFAULT '09:00'"); }

try { $pdo->query("SELECT hora_cierre FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN hora_cierre VARCHAR(5) DEFAULT '18:00'"); }

try { $pdo->query("SELECT intervalo_turnos FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN intervalo_turnos VARCHAR(50) DEFAULT 'servicio'"); }

try { $pdo->query("SELECT tiempo_entre_turnos FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN tiempo_entre_turnos INT DEFAULT 0"); }

try { $pdo->query("SELECT fondo FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN fondo VARCHAR(255) DEFAULT NULL"); }

try { $pdo->query("SELECT color_calendario FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN color_calendario VARCHAR(20) DEFAULT '#1e293b'"); }

try { $pdo->query("SELECT texto_calendario FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN texto_calendario VARCHAR(10) DEFAULT 'blanco'"); }

try { $pdo->query("SELECT horarios_detallados_json FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN horarios_detallados_json LONGTEXT DEFAULT NULL"); }

try { $pdo->query("SELECT alineacion_servicios FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN alineacion_servicios VARCHAR(20) DEFAULT 'left'"); }

try { $pdo->query("SELECT titulo FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN titulo VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT subtitulo FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN subtitulo VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT notificaciones_email FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN notificaciones_email TINYINT DEFAULT 1"); }

try { $pdo->query("SELECT modo_reservas FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN modo_reservas VARCHAR(50) DEFAULT 'libre'"); }

try { $pdo->query("SELECT turnos_simultaneos FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN turnos_simultaneos VARCHAR(10) DEFAULT 'no'"); }

try { $pdo->query("SELECT anticipacion_turno_min FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN anticipacion_turno_min INT DEFAULT 0"); }

try { $pdo->query("SELECT anticipacion_cupos_min FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN anticipacion_cupos_min INT DEFAULT 0"); }

try { $pdo->query("SELECT tipo_calendario FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN tipo_calendario VARCHAR(20) DEFAULT 'clasico'"); }

try { $pdo->query("SELECT texto_local FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN texto_local TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT ubicacion_maps FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN ubicacion_maps TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT cursos_html FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN cursos_html LONGTEXT DEFAULT NULL"); }

try { $pdo->query("SELECT cursos_json FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN cursos_json LONGTEXT DEFAULT NULL"); }

try { $pdo->query("SELECT hora_descanso_inicio FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN hora_descanso_inicio VARCHAR(5) DEFAULT ''"); }

try { $pdo->query("SELECT hora_descanso_fin FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN hora_descanso_fin VARCHAR(5) DEFAULT ''"); }

try { $pdo->query("SELECT usar_fondo_degrade FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN usar_fondo_degrade INT DEFAULT 1"); }

try { $pdo->query("SELECT primer_dia_semana FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN primer_dia_semana INT DEFAULT 1"); }

try { $pdo->query("SELECT datos_transferencia FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN datos_transferencia TEXT DEFAULT NULL"); }

try { $pdo->query("SELECT porcentaje_sena FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN porcentaje_sena INT DEFAULT 100"); }

try { $pdo->query("SELECT dias_trabajo FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN dias_trabajo VARCHAR(50) DEFAULT '1,2,3,4,5,6'"); }

try { $pdo->query("SELECT profesionales_json FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN profesionales_json LONGTEXT DEFAULT NULL"); }

try { $pdo->query("SELECT confirmacion_automatica FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN confirmacion_automatica VARCHAR(10) DEFAULT 'no'"); }

try { $pdo->query("SELECT metodos_pago FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN metodos_pago VARCHAR(255) DEFAULT ''"); }

try { $pdo->query("SELECT limite_eliminacion_dias FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN limite_eliminacion_dias INT DEFAULT 0"); }

try { $pdo->query("SELECT auto_renovar_vencimiento FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN auto_renovar_vencimiento VARCHAR(10) DEFAULT 'si'"); }

try { $pdo->query("SELECT reserva_sena_1h FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN reserva_sena_1h TINYINT(1) DEFAULT 0"); }

try { $pdo->query("SELECT whatsapp_comprobante FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN whatsapp_comprobante VARCHAR(60) DEFAULT ''"); }

try { $pdo->query("SELECT enviar_msj_automaticos FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN enviar_msj_automaticos TINYINT(1) DEFAULT 0"); }

try { $pdo->query("SELECT usar_cupones_descuento FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN usar_cupones_descuento TINYINT(1) DEFAULT 0"); }

try { $pdo->query("SELECT cupon_descuento_pct FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN cupon_descuento_pct INT DEFAULT 10"); }

try { $pdo->query("SELECT cupon_duracion_horas FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN cupon_duracion_horas INT DEFAULT 24"); }

try { $pdo->query("SELECT dias_retorno_clientes FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN dias_retorno_clientes INT DEFAULT 30"); }

try { $pdo->query("SELECT permitir_acumular_cupones FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN permitir_acumular_cupones TINYINT(1) DEFAULT 0"); }

try { $pdo->query("SELECT email_resumen_diario FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_resumen_diario TINYINT(1) DEFAULT 1"); }

try { $pdo->query("SELECT email_recordatorio_anticipacion FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_recordatorio_anticipacion INT DEFAULT 2"); }

try { $pdo->query("SELECT email_notif_inmediata FROM configuracion_web LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_notif_inmediata TINYINT(1) DEFAULT 1"); }

try { $pdo->query("SELECT email_listado_clases FROM configuracion_web LIMIT 1"); }
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_listado_clases TINYINT(1) DEFAULT 1"); }

try { $pdo->query("SELECT email_listado_clases_min FROM configuracion_web LIMIT 1"); }
catch(Exception $e) { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_listado_clases_min INT DEFAULT 30"); }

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
} catch(Exception $e) {}

// Auto-migración de columnas de horarios propios en personal_negocio
try { $pdo->query("SELECT dias_trabajo FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN dias_trabajo VARCHAR(50) DEFAULT NULL"); }

try { $pdo->query("SELECT hora_apertura FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN hora_apertura VARCHAR(10) DEFAULT NULL"); }

try { $pdo->query("SELECT hora_cierre FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN hora_cierre VARCHAR(10) DEFAULT NULL"); }

try { $pdo->query("SELECT hora_descanso_inicio FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN hora_descanso_inicio VARCHAR(10) DEFAULT NULL"); }

try { $pdo->query("SELECT hora_descanso_fin FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN hora_descanso_fin VARCHAR(10) DEFAULT NULL"); }

try { $pdo->query("SELECT horarios_detallados_json FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN horarios_detallados_json LONGTEXT DEFAULT NULL"); }

try { $pdo->query("SELECT tipo_calendario FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN tipo_calendario VARCHAR(20) DEFAULT NULL"); }

try { $pdo->query("SELECT metodos_pago FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN metodos_pago VARCHAR(255) DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT porcentaje_sena FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN porcentaje_sena INT DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT reserva_sena_1h FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN reserva_sena_1h TINYINT(1) DEFAULT NULL"); } catch(Exception $ex) {} }

try { $pdo->query("SELECT whatsapp_comprobante FROM personal_negocio LIMIT 1"); } 
catch(Exception $e) { try { $pdo->exec("ALTER TABLE personal_negocio ADD COLUMN whatsapp_comprobante VARCHAR(60) DEFAULT NULL"); } catch(Exception $ex) {} }

// =========================================================================
// AUTO-SUSPENSIÓN DE NEGOCIOS VENCIDOS (ejecución máxima 1 vez por hora)
// =========================================================================
@file_put_contents($_webMigFlag, '1');
}

$_autoSuspFlag = sys_get_temp_dir() . '/agendatina_autosusp.flag';
if (!file_exists($_autoSuspFlag) || (time() - (int)@filemtime($_autoSuspFlag)) > 3600) {
    @touch($_autoSuspFlag);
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
    } catch(Exception $e) { /* Ejecución silenciosa */ }
}

// Petición GET: Devolver los datos actuales desde la BD
if ($_SERVER['REQUEST_METHOD'] === 'GET') {

    try {
        $id_negocio = null;
        
        if (!empty($_GET['n'])) {
            $ruta = $_GET['n'];
            $stmtNegocio = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :sub LIMIT 1");
            $stmtNegocio->execute(['sub' => $ruta]);
            $negocio = $stmtNegocio->fetch();
            if ($negocio) {
                $id_negocio = $negocio['id'];
            }
        }
        if (!$id_negocio && $sessionNegocioId) {
            // Si el administrador/profesional está logueado y no se resolvió una ruta pública válida, usamos su sesión
            $id_negocio = $sessionNegocioId;
        }

        if (!$id_negocio) {
            echo json_encode([]); exit;
        }

        $stmt = $pdo->prepare("SELECT color_primario, color_secundario, color_primario_web, color_secundario_web, color_fondo, colores_extra_json, url_logo AS logo, fondo, mensaje_bienvenida AS titulo, subtitulo, whatsapp_contacto, instagram_url, hora_apertura, hora_cierre, intervalo_turnos, tiempo_entre_turnos, turnos_simultaneos, confirmacion_automatica, anticipacion_turno_min, anticipacion_cupos_min, alineacion_servicios, tipo_calendario, texto_local, ubicacion_maps, cursos_html, cursos_json, profesionales_json, hora_descanso_inicio, hora_descanso_fin, dias_trabajo, metodos_pago, limite_eliminacion_dias, horarios_detallados_json, usar_fondo_degrade, primer_dia_semana, datos_transferencia, porcentaje_sena, notificaciones_email, modo_reservas, auto_renovar_vencimiento, reserva_sena_1h, whatsapp_comprobante, enviar_msj_automaticos, usar_cupones_descuento, cupon_descuento_pct, cupon_duracion_horas, dias_retorno_clientes, permitir_acumular_cupones, email_resumen_diario, email_recordatorio_anticipacion, email_notif_inmediata, email_listado_clases, email_listado_clases_min FROM configuracion_web WHERE id_negocio = :id_negocio");
        $stmt->execute(['id_negocio' => $id_negocio]);
        $config = $stmt->fetch();
        
        if (!$config) {
            // Si no hay configuración aún, devolvemos valores por defecto de marca Agendatina
            $config = [
                'color_primario' => '#d11149',
                'color_secundario' => '#fc8712',
                'color_primario_web' => '#d11149',
                'color_secundario_web' => '#fc8712',
                'intervalo_turnos' => 'servicio',
                'tiempo_entre_turnos' => 0
            ];
        } else {
            if (empty($config['color_primario'])) $config['color_primario'] = '#d11149';
            if (empty($config['color_secundario'])) $config['color_secundario'] = '#fc8712';
            if (empty($config['color_primario_web'])) $config['color_primario_web'] = '#d11149';
            if (empty($config['color_secundario_web'])) $config['color_secundario_web'] = '#fc8712';
            if (empty($config['intervalo_turnos'])) {
                $config['intervalo_turnos'] = 'servicio';
            }
            if (!isset($config['tiempo_entre_turnos'])) {
                $config['tiempo_entre_turnos'] = 0;
            }
        }
        if (false) {
            // Si no hay configuración aún, devolvemos un array vacío
            $config = [];
        }
        
        // Si el título de la página web está vacío, podemos usar el nombre del negocio de la BD como alternativa
        $stmtN = $pdo->prepare("SELECT nombre_fantasia, plan, estado_pago, ultimo_pago, fecha_alta, dias_prueba, ruta FROM negocios WHERE id = :id");
        $stmtN->execute(['id' => $id_negocio]);
        $n = $stmtN->fetch();
        
        $isOwnerSession = ($sessionNegocioId !== null && (int)$sessionNegocioId === (int)$id_negocio);

        $isBusinessDemo = false;
        if ($n) {
            $rutaLower = strtolower(trim((string)($n['ruta'] ?? '')));
            $isBusinessDemo = ($rutaLower === 'demo' || strpos($rutaLower, 'demo-') === 0);
            $realNombre = trim((string)($n['nombre_fantasia'] ?? ''));

            if (!$isBusinessDemo && trim((string)($config['titulo'] ?? '')) === 'Agendatina Studio' && $realNombre !== '' && strcasecmp($realNombre, 'Agendatina') !== 0 && strcasecmp($realNombre, 'Agendatina Studio') !== 0) {
                $config['titulo'] = $realNombre;
                try {
                    $pdo->prepare("UPDATE configuracion_web SET mensaje_bienvenida = ? WHERE id_negocio = ? AND mensaje_bienvenida = 'Agendatina Studio'")
                        ->execute([$realNombre, $id_negocio]);
                    try {
                        $pdo->prepare("UPDATE configuracion_web SET titulo = ? WHERE id_negocio = ? AND titulo = 'Agendatina Studio'")
                            ->execute([$realNombre, $id_negocio]);
                    } catch (Throwable $eTit) {}
                } catch (Throwable $eRepWeb) {}
            }

            if (empty($config['titulo']) && !empty($n['nombre_fantasia'])) {
                $config['titulo'] = $n['nombre_fantasia'];
            }
            $config['plan'] = $n['plan'] ?? 'Basico';
            $config['ruta'] = $n['ruta'] ?? '';

            if ($isOwnerSession) {
                $config['estado_pago'] = $n['estado_pago'] ?? 'prueba';
                $config['ultimo_pago'] = $n['ultimo_pago'] ?? null;
                $config['fecha_alta'] = $n['fecha_alta'] ?? null;
                $config['dias_prueba'] = $n['dias_prueba'] ?? 15;
            }
        }
        
        $config['is_demo'] = $isBusinessDemo;

        // Cargar estadísticas de notificaciones WhatsApp para la bolsa global del negocio (solo para el dueño autenticado)
        if ($isOwnerSession) {
            try {
                $currentMonthStr = date('Y-m');
                $stmtNW = $pdo->prepare("SELECT plan, wpp_enviados_mes, mes_wpp_contador FROM negocios WHERE id = ?");
                $stmtNW->execute([$id_negocio]);
                $bizW = $stmtNW->fetch(PDO::FETCH_ASSOC);

                if ($bizW) {
                    if ($bizW['mes_wpp_contador'] !== $currentMonthStr) {
                        try {
                            $pdo->prepare("UPDATE negocios SET wpp_enviados_mes = 0, mes_wpp_contador = ? WHERE id = ?")->execute([$currentMonthStr, $id_negocio]);
                            $bizW['wpp_enviados_mes'] = 0;
                        } catch(Exception $eUpW) {}
                    }

                    $profCount = 1;
                    try {
                        $stmtProf = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio WHERE id_negocio = ?");
                        $stmtProf->execute([$id_negocio]);
                        $profCount = max(1, (int)$stmtProf->fetchColumn());
                    } catch(Exception $eP) {}

                    $planLower = strtolower($bizW['plan'] ?? 'basico');
                    $isBasic = strpos($planLower, 'básico') !== false || strpos($planLower, 'basico') !== false || strpos($planLower, 'simple') !== false;
                    $isPremium = strpos($planLower, 'premium') !== false || strpos($planLower, 'completo') !== false;

                    $extraProfs = max(0, $profCount - 1);
                    $wppBase = $isBasic ? 0 : ($isPremium ? 100 : 50);
                    $wppBonus = $isBasic ? 0 : ($extraProfs * 10);
                    $wppLimiteTotal = $wppBase + $wppBonus;
                    $wppUsados = (int)($bizW['wpp_enviados_mes'] ?? 0);
                    $wppExcedentes = max(0, $wppUsados - $wppLimiteTotal);
                    $wppCostoExtra = $wppExcedentes * 60;

                    $config['wpp_stats'] = [
                        'habilitado' => !$isBasic,
                        'plan' => $bizW['plan'] ?? 'Básico',
                        'profesionales_count' => $profCount,
                        'extra_profesionales' => $extraProfs,
                        'base' => $wppBase,
                        'bonus' => $wppBonus,
                        'limite_total' => $wppLimiteTotal,
                        'usados' => $wppUsados,
                        'excedentes' => $wppExcedentes,
                        'costo_extra_ars' => $wppCostoExtra
                    ];
                }
            } catch(Exception $eWppStats) {}
        }

        // Consolidación del equipo de trabajo (personal_negocio + servicios)
        $profs_array = [];
        if (!empty($config['profesionales_json'])) {
            $profs_array = json_decode($config['profesionales_json'], true);
            if (!is_array($profs_array)) $profs_array = [];
        }

        try {
            $stmtProfs = $pdo->prepare("SELECT u.nombre_completo FROM usuarios u JOIN personal_negocio pn ON u.id = pn.id_usuario WHERE pn.id_negocio = :id");
            $stmtProfs->execute(['id' => $id_negocio]);
            $dbProfs = $stmtProfs->fetchAll(PDO::FETCH_COLUMN);
            foreach ($dbProfs as $pName) {
                if ($pName && trim($pName) !== '') {
                    $pNameTrim = trim($pName);
                    $found = false;
                    foreach ($profs_array as $existingP) {
                        if (isset($existingP['nombre']) && strcasecmp(trim($existingP['nombre']), $pNameTrim) === 0) {
                            $found = true; break;
                        }
                    }
                    if (!$found) {
                        $profs_array[] = ['nombre' => $pNameTrim, 'descripcion' => 'Profesional del equipo', 'foto' => ''];
                    }
                }
            }
        } catch(Exception $eProfs) {}

        try {
            $stmtServProfs = $pdo->prepare("SELECT DISTINCT profesional, foto_profesional FROM servicios WHERE id_negocio = :id AND profesional IS NOT NULL AND profesional != '' AND profesional != 'Cualquiera (Sin preferencia)'");
            $stmtServProfs->execute(['id' => $id_negocio]);
            $servProfs = $stmtServProfs->fetchAll(PDO::FETCH_ASSOC);
            foreach ($servProfs as $sProf) {
                $pNameTrim = trim($sProf['profesional']);
                if ($pNameTrim !== '') {
                    $found = false;
                    foreach ($profs_array as &$existingP) {
                        if (isset($existingP['nombre']) && strcasecmp(trim($existingP['nombre']), $pNameTrim) === 0) {
                            $found = true;
                            if (empty($existingP['foto']) && !empty($sProf['foto_profesional'])) {
                                $existingP['foto'] = $sProf['foto_profesional'];
                            }
                            break;
                        }
                    }
                    if (!$found) {
                        $profs_array[] = ['nombre' => $pNameTrim, 'descripcion' => 'Especialista en servicios del equipo', 'foto' => $sProf['foto_profesional'] ?? ''];
                    }
                }
            }
            unset($existingP);
        } catch(Exception $eServ) {}

        $config['profesionales_json'] = json_encode($profs_array);

        // Si el usuario en sesión es profesional, superponer sus horarios y formas de pago personales
        $userRole = $sessionUserRole;
        $userId = $sessionUserId;
        if ($userId && $id_negocio) {
            try {
                $stmtCheckPn = $pdo->prepare("SELECT rol_en_local, dias_trabajo, hora_apertura, hora_cierre, hora_descanso_inicio, hora_descanso_fin, horarios_detallados_json, datos_transferencia, metodos_pago, porcentaje_sena, reserva_sena_1h, whatsapp_comprobante FROM personal_negocio WHERE id_negocio = :id AND id_usuario = :uid LIMIT 1");
                $stmtCheckPn->execute(['id' => $id_negocio, 'uid' => $userId]);
                $profRow = $stmtCheckPn->fetch(PDO::FETCH_ASSOC);
                if ($profRow) {
                    if (!$userRole) $userRole = $profRow['rol_en_local'];
                    if ($profRow['rol_en_local'] === 'profesional') {
                        $config['rol_usuario'] = 'profesional';
                        $config['es_horario_personal'] = true;
                        if (!empty($profRow['dias_trabajo'])) $config['dias_trabajo'] = $profRow['dias_trabajo'];
                        if (!empty($profRow['hora_apertura'])) $config['hora_apertura'] = $profRow['hora_apertura'];
                        if (!empty($profRow['hora_cierre'])) $config['hora_cierre'] = $profRow['hora_cierre'];
                        if (isset($profRow['hora_descanso_inicio']) && $profRow['hora_descanso_inicio'] !== '') $config['hora_descanso_inicio'] = $profRow['hora_descanso_inicio'];
                        if (isset($profRow['hora_descanso_fin']) && $profRow['hora_descanso_fin'] !== '') $config['hora_descanso_fin'] = $profRow['hora_descanso_fin'];
                        if (!empty($profRow['horarios_detallados_json']) && $profRow['horarios_detallados_json'] !== '{}') {
                            $config['horarios_detallados_json'] = $profRow['horarios_detallados_json'];
                        }
                        if (!empty($profRow['metodos_pago'])) {
                            $config['metodos_pago'] = $profRow['metodos_pago'];
                        }
                        if ($profRow['porcentaje_sena'] !== null) {
                            $config['porcentaje_sena'] = (int)$profRow['porcentaje_sena'];
                        }
                        if ($profRow['reserva_sena_1h'] !== null) {
                            $config['reserva_sena_1h'] = (int)$profRow['reserva_sena_1h'];
                        }
                        if (isset($profRow['whatsapp_comprobante']) && trim($profRow['whatsapp_comprobante']) !== '') {
                            $config['whatsapp_comprobante'] = trim($profRow['whatsapp_comprobante']);
                        }
                        $config['datos_transferencia_negocio'] = $config['datos_transferencia'] ?? '';
                        $config['datos_transferencia'] = ($profRow['datos_transferencia'] !== null && trim($profRow['datos_transferencia']) !== '') ? trim($profRow['datos_transferencia']) : ($config['datos_transferencia'] ?? '');
                        $config['datos_transferencia_personal'] = $profRow['datos_transferencia'] ?? '';
                    }
                }
            } catch(Exception $ePnProf) {}
        }

        if (ob_get_length()) ob_clean();
        echo json_encode($config);
    } catch (Exception $e) {
        // Fallback resiliente para no romper el panel del usuario
        $fallbackConfig = [
            'titulo' => 'Mi Negocio',
            'plan' => 'Basico',
            'color_primario' => '#D11149',
            'color_secundario' => '#FC8712',
            'tipo_calendario' => 'clasico',
            'error_warning' => $e->getMessage()
        ];
        if (ob_get_length()) ob_clean();
        echo json_encode($fallbackConfig);
    }
    exit;
}

// Petición POST: Guardar los nuevos datos en la BD
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Solo permitir si el administrador está logueado en su negocio
    if (!isset($_SESSION['id_negocio'])) {
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => false, 'error' => 'No autorizado. Inicia sesión.']);
        exit;
    }
    
    $id_negocio = $_SESSION['id_negocio']; // Sacamos el id de la sesión

    $contentType = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
    if (strpos($contentType, 'application/json') !== false) {
        $data = json_decode(file_get_contents('php://input'), true);
    } else {
        $data = $_POST;
    }

    try {
        $stmtOld = $pdo->prepare("SELECT * FROM configuracion_web WHERE id_negocio = ?");
        $stmtOld->execute([$id_negocio]);
        $oldData = $stmtOld->fetch() ?: [];

        // Acción rápida: habilitar un día cerrado del negocio desde Servicios (horarios propios)
        if (($data['action'] ?? '') === 'abrir_dia_negocio') {
            $diaNum = isset($data['dia']) ? (string)trim($data['dia']) : '';
            if (!in_array($diaNum, ['0','1','2','3','4','5','6'], true)) {
                if (ob_get_length()) ob_clean();
                echo json_encode(['success' => false, 'error' => 'Día inválido.']);
                exit;
            }
            $uRoleQuick = $_SESSION['rol_en_local'] ?? 'admin';
            if ($uRoleQuick === 'profesional') {
                $uPermsQuick = $_SESSION['permisos'] ?? [];
                if (empty($uPermsQuick['ajustes'])) {
                    if (ob_get_length()) ob_clean();
                    echo json_encode(['success' => false, 'error' => 'Solo el administrador puede modificar los días de apertura del negocio.']);
                    exit;
                }
            }
            $hOpenQ = (!empty($oldData['hora_apertura']) && $oldData['hora_apertura'] !== '00:00:00') ? substr($oldData['hora_apertura'], 0, 5) : '09:00';
            $hCloseQ = (!empty($oldData['hora_cierre']) && $oldData['hora_cierre'] !== '00:00:00') ? substr($oldData['hora_cierre'], 0, 5) : '18:00';
            $diasRaw = isset($oldData['dias_trabajo']) && $oldData['dias_trabajo'] !== '' ? $oldData['dias_trabajo'] : '1,2,3,4,5,6';
            $diasArr = array_values(array_unique(array_filter(array_map('trim', explode(',', $diasRaw)), fn($v) => in_array($v, ['0','1','2','3','4','5','6'], true))));
            if (!in_array($diaNum, $diasArr, true)) {
                $diasArr[] = $diaNum;
            }
            sort($diasArr);
            $newDiasStr = implode(',', $diasArr);

            $hDetRaw = $oldData['horarios_detallados_json'] ?? '';
            $hDetArr = !empty($hDetRaw) ? json_decode($hDetRaw, true) : null;
            $newHDetJson = $hDetRaw;
            if (is_array($hDetArr) && count($hDetArr) > 0) {
                $hDetArr[$diaNum] = [
                    'activo' => true,
                    'tramos' => [['inicio' => $hOpenQ, 'fin' => $hCloseQ]]
                ];
                $newHDetJson = json_encode($hDetArr, JSON_UNESCAPED_UNICODE);
            }

            if ($oldData) {
                $stmtUpdDay = $pdo->prepare("UPDATE configuracion_web SET dias_trabajo = :d, horarios_detallados_json = :hd WHERE id_negocio = :id");
                $stmtUpdDay->execute(['d' => $newDiasStr, 'hd' => $newHDetJson, 'id' => $id_negocio]);
            } else {
                $stmtInsDay = $pdo->prepare("INSERT INTO configuracion_web (id_negocio, dias_trabajo, hora_apertura, hora_cierre, horarios_detallados_json) VALUES (:id, :d, :ho, :hc, :hd)");
                $stmtInsDay->execute(['id' => $id_negocio, 'd' => $newDiasStr, 'ho' => $hOpenQ, 'hc' => $hCloseQ, 'hd' => $newHDetJson]);
            }
            if (ob_get_length()) ob_clean();
            echo json_encode([
                'success' => true,
                'dias_trabajo' => $newDiasStr,
                'horarios_detallados_json' => $newHDetJson,
                'hora_apertura' => $hOpenQ,
                'hora_cierre' => $hCloseQ
            ]);
            exit;
        }

        // Validar permisos si el rol es profesional
        $userRole = $_SESSION['rol_en_local'] ?? null;
        if (!$userRole && isset($_SESSION['user_id'])) {
            $stmtCheckRole = $pdo->prepare("SELECT rol_en_local, permisos FROM personal_negocio WHERE id_negocio = ? AND id_usuario = ? LIMIT 1");
            $stmtCheckRole->execute([$id_negocio, $_SESSION['user_id']]);
            $pnRow = $stmtCheckRole->fetch(PDO::FETCH_ASSOC);
            if ($pnRow) {
                $userRole = $pnRow['rol_en_local'];
                $_SESSION['rol_en_local'] = $userRole;
                if (!empty($pnRow['permisos'])) {
                    $_SESSION['permisos'] = json_decode($pnRow['permisos'], true);
                }
            }
        }

        if ($userRole === 'profesional') {
            $userPerms = $_SESSION['permisos'] ?? [];
            $canWeb = !empty($userPerms['web']);

            // Si el profesional está guardando horarios de agenda, descansos o sus métodos de pago personales
            $isScheduleOrPersonalUpdate = isset($data['hora_apertura']) || isset($data['dias_trabajo']) || isset($data['horarios_detallados_json']) || isset($data['hora_descanso_inicio']) || isset($data['datos_transferencia']) || isset($data['metodos_pago']) || isset($data['porcentaje_sena']) || isset($data['reserva_sena_1h']) || isset($data['whatsapp_comprobante']);

            if ($isScheduleOrPersonalUpdate) {
                $fieldsToUpdate = [];
                $params = ['id_negocio' => $id_negocio, 'id_usuario' => $_SESSION['user_id']];

                if (isset($data['hora_apertura'])) { $fieldsToUpdate[] = "hora_apertura = :ha"; $params['ha'] = $data['hora_apertura'] ?? '09:00'; }
                if (isset($data['hora_cierre'])) { $fieldsToUpdate[] = "hora_cierre = :hc"; $params['hc'] = $data['hora_cierre'] ?? '18:00'; }
                if (isset($data['hora_descanso_inicio'])) { $fieldsToUpdate[] = "hora_descanso_inicio = :hdi"; $params['hdi'] = $data['hora_descanso_inicio'] ?? ''; }
                if (isset($data['hora_descanso_fin'])) { $fieldsToUpdate[] = "hora_descanso_fin = :hdf"; $params['hdf'] = $data['hora_descanso_fin'] ?? ''; }
                if (isset($data['dias_trabajo'])) { $fieldsToUpdate[] = "dias_trabajo = :dt"; $params['dt'] = $data['dias_trabajo'] ?? '1,2,3,4,5,6'; }
                if (isset($data['horarios_detallados_json'])) { $fieldsToUpdate[] = "horarios_detallados_json = :hdj"; $params['hdj'] = $data['horarios_detallados_json'] ?? '{}'; }
                if (isset($data['metodos_pago'])) { $fieldsToUpdate[] = "metodos_pago = :mp"; $params['mp'] = trim((string)$data['metodos_pago']); }
                if (isset($data['porcentaje_sena'])) { $fieldsToUpdate[] = "porcentaje_sena = :ps"; $params['ps'] = max(1, min(100, (int)$data['porcentaje_sena'])); }
                if (isset($data['reserva_sena_1h'])) { $fieldsToUpdate[] = "reserva_sena_1h = :rs1h"; $params['rs1h'] = !empty($data['reserva_sena_1h']) ? 1 : 0; }
                if (isset($data['whatsapp_comprobante'])) { $fieldsToUpdate[] = "whatsapp_comprobante = :wc"; $params['wc'] = trim((string)$data['whatsapp_comprobante']); }
                
                $dtfVal = $data['datos_transferencia'] ?? null;
                if ($dtfVal !== null) {
                    $fieldsToUpdate[] = "datos_transferencia = :dtf";
                    $params['dtf'] = trim((string)$dtfVal);
                }

                if (!empty($fieldsToUpdate)) {
                    $sqlUpPn = "UPDATE personal_negocio SET " . implode(", ", $fieldsToUpdate) . " WHERE id_negocio = :id_negocio AND id_usuario = :id_usuario";
                    $stmtUpPn = $pdo->prepare($sqlUpPn);
                    $stmtUpPn->execute($params);
                }

                if (ob_get_length()) ob_clean();
                echo json_encode([
                    'success' => true,
                    'mensaje' => 'Tus ajustes personales, horarios y formas de pago han sido actualizados con éxito.',
                    'es_horario_personal' => true
                ]);
                exit;
            }

            if (!$canWeb) {
                echo json_encode(['success' => false, 'error' => 'Acceso denegado. No tienes permisos para modificar la página web de este negocio.']);
                exit;
            }

            // Si es profesional con permiso web, no puede modificar ajustes generales del negocio
            $adminOnlyFields = ['hora_apertura', 'hora_cierre', 'dias_trabajo', 'metodos_pago', 'limite_eliminacion_dias', 'intervalo_turnos', 'tiempo_entre_turnos', 'turnos_simultaneos', 'datos_transferencia', 'porcentaje_sena', 'modo_reservas'];
            foreach ($adminOnlyFields as $field) {
                if (isset($data[$field]) && isset($oldData[$field]) && $data[$field] != $oldData[$field]) {
                    echo json_encode(['success' => false, 'error' => 'Acceso denegado. Solo el administrador puede modificar la configuración general y horarios del negocio.']);
                    exit;
                }
            }
        }
        
        $maxSize = 2 * 1024 * 1024; // Límite de 2MB

        // Subir LOGO si fue enviado por archivo
        if (isset($_FILES['logo_file']) && $_FILES['logo_file']['error'] === UPLOAD_ERR_OK) {
            $fileL = $_FILES['logo_file'];

            // 1. Validar extensión de logo contra una lista blanca
            $extL = strtolower(pathinfo($fileL['name'], PATHINFO_EXTENSION));
            $allowedImgExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
            if (!in_array($extL, $allowedImgExtensions)) {
                echo json_encode(['success' => false, 'error' => 'Formato de logo no permitido. Extensión inválida.']);
                exit;
            }

            // 2. Validar tipo MIME real del logo en el servidor
            $allowedImgMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
            $realMimeL = '';
            if (function_exists('finfo_open')) {
                $finfo = finfo_open(FILEINFO_MIME_TYPE);
                $realMimeL = finfo_file($finfo, $fileL['tmp_name']);
                finfo_close($finfo);
            } elseif (function_exists('mime_content_type')) {
                $realMimeL = mime_content_type($fileL['tmp_name']);
            } else {
                $realMimeL = $fileL['type'];
            }
            if (!in_array($realMimeL, $allowedImgMimes)) {
                echo json_encode(['success' => false, 'error' => 'Contenido de logo no permitido. Tipo MIME inválido.']);
                exit;
            }

            if ($fileL['size'] > $maxSize) {
                http_response_code(413); // Payload Too Large
                echo json_encode(['success' => false, 'error' => 'El logo es demasiado pesado. El límite es 2MB.']);
                exit;
            }

            $uploadDirL = dirname(__DIR__) . '/uploads/logos/';
            if (!is_dir($uploadDirL)) mkdir($uploadDirL, 0755, true);
            $filenameL = 'logo_' . $id_negocio . '_' . time() . '.' . $extL;
            if (move_uploaded_file($fileL['tmp_name'], $uploadDirL . $filenameL)) {
                $data['logo'] = 'uploads/logos/' . $filenameL;
            }
        }

        // Subir FONDO si fue enviado por archivo
        if (isset($_FILES['fondo_file']) && $_FILES['fondo_file']['error'] === UPLOAD_ERR_OK) {
            $fileF = $_FILES['fondo_file'];

            // 1. Validar extensión de fondo contra una lista blanca
            $extF = strtolower(pathinfo($fileF['name'], PATHINFO_EXTENSION));
            $allowedImgExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
            if (!in_array($extF, $allowedImgExtensions)) {
                echo json_encode(['success' => false, 'error' => 'Formato de imagen de fondo no permitido. Extensión inválida.']);
                exit;
            }

            // 2. Validar tipo MIME real del fondo en el servidor
            $allowedImgMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
            $realMimeF = '';
            if (function_exists('finfo_open')) {
                $finfo = finfo_open(FILEINFO_MIME_TYPE);
                $realMimeF = finfo_file($finfo, $fileF['tmp_name']);
                finfo_close($finfo);
            } elseif (function_exists('mime_content_type')) {
                $realMimeF = mime_content_type($fileF['tmp_name']);
            } else {
                $realMimeF = $fileF['type'];
            }
            if (!in_array($realMimeF, $allowedImgMimes)) {
                echo json_encode(['success' => false, 'error' => 'Contenido de imagen de fondo no permitido. Tipo MIME inválido.']);
                exit;
            }

            if ($fileF['size'] > $maxSize) {
                http_response_code(413);
                echo json_encode(['success' => false, 'error' => 'La imagen de fondo es demasiado pesada. El límite es 2MB.']);
                exit;
            }

            $uploadDirF = dirname(__DIR__) . '/uploads/fondos/';
            if (!is_dir($uploadDirF)) mkdir($uploadDirF, 0755, true);
            $filenameF = 'fondo_' . $id_negocio . '_' . time() . '.' . $extF;
            if (move_uploaded_file($fileF['tmp_name'], $uploadDirF . $filenameF)) {
                $data['fondo'] = 'uploads/fondos/' . $filenameF;
            }
        }
        
        $color_primario = isset($data['color_primario']) ? $data['color_primario'] : ($oldData['color_primario'] ?? '#D11149');
        $color_secundario = isset($data['color_secundario']) ? $data['color_secundario'] : ($oldData['color_secundario'] ?? '#FC8712');
        $color_primario_web = isset($data['color_primario_web']) ? $data['color_primario_web'] : ($oldData['color_primario_web'] ?? '#D11149');
        $color_secundario_web = isset($data['color_secundario_web']) ? $data['color_secundario_web'] : ($oldData['color_secundario_web'] ?? '#FC8712');
        $color_fondo = isset($data['color_fondo']) ? $data['color_fondo'] : ($oldData['color_fondo'] ?? '#ffffff');
        $oldLogoPath = trim((string)($oldData['url_logo'] ?? ''));
        $oldFondoPath = trim((string)($oldData['fondo'] ?? ''));
        $url_logo = isset($data['logo']) ? $data['logo'] : $oldLogoPath;
        $url_fondo = isset($data['fondo']) ? $data['fondo'] : $oldFondoPath;

        $safeDeleteLocalUpload = function ($relPath) {
            $relPath = trim((string)$relPath);
            if ($relPath === '' || stripos($relPath, 'uploads/') !== 0) return;
            $baseUploads = realpath(__DIR__ . '/../uploads');
            $fullPath = realpath(__DIR__ . '/../' . $relPath);
            if ($baseUploads && $fullPath && strpos($fullPath, $baseUploads) === 0 && is_file($fullPath)) {
                @unlink($fullPath);
            }
        };

        if (isset($data['remove_logo']) && $data['remove_logo'] == '1') {
            $safeDeleteLocalUpload($oldLogoPath);
            $url_logo = '';
        } elseif ($oldLogoPath !== '' && $url_logo !== $oldLogoPath) {
            $safeDeleteLocalUpload($oldLogoPath);
        }
        if (isset($data['remove_fondo']) && $data['remove_fondo'] == '1') {
            $safeDeleteLocalUpload($oldFondoPath);
            $url_fondo = '';
        } elseif ($oldFondoPath !== '' && $url_fondo !== $oldFondoPath) {
            $safeDeleteLocalUpload($oldFondoPath);
        }
        $mensaje_bienvenida = isset($data['titulo']) ? $data['titulo'] : ($oldData['mensaje_bienvenida'] ?? '');
        $whatsapp_contacto = isset($data['whatsapp_contacto']) ? $data['whatsapp_contacto'] : ($oldData['whatsapp_contacto'] ?? '');
        $instagram_url = isset($data['instagram_url']) ? $data['instagram_url'] : ($oldData['instagram_url'] ?? '');
        $hora_apertura = isset($data['hora_apertura']) ? $data['hora_apertura'] : ($oldData['hora_apertura'] ?? '09:00');
        $hora_cierre = isset($data['hora_cierre']) ? $data['hora_cierre'] : ($oldData['hora_cierre'] ?? '18:00');
        $intervalo_turnos = isset($data['intervalo_turnos']) && trim((string)$data['intervalo_turnos']) !== '' ? trim((string)$data['intervalo_turnos']) : ($oldData['intervalo_turnos'] ?? 'servicio');
        $tiempo_entre_turnos = isset($data['tiempo_entre_turnos']) ? max(0, (int)$data['tiempo_entre_turnos']) : (isset($oldData['tiempo_entre_turnos']) ? max(0, (int)$oldData['tiempo_entre_turnos']) : 0);
        $turnos_simultaneos = isset($data['turnos_simultaneos']) ? $data['turnos_simultaneos'] : ($oldData['turnos_simultaneos'] ?? 'no');
        $confirmacion_automatica = isset($data['confirmacion_automatica']) ? $data['confirmacion_automatica'] : ($oldData['confirmacion_automatica'] ?? 'no');
        $anticipacion_turno_min = isset($data['anticipacion_turno_min']) ? max(0, (int)$data['anticipacion_turno_min']) : ($oldData['anticipacion_turno_min'] ?? 0);
        $anticipacion_cupos_min = isset($data['anticipacion_cupos_min']) ? max(0, (int)$data['anticipacion_cupos_min']) : ($oldData['anticipacion_cupos_min'] ?? 0);
        $subtitulo = isset($data['subtitulo']) ? $data['subtitulo'] : ($oldData['subtitulo'] ?? '');
        $alineacion_servicios = isset($data['alineacion_servicios']) ? $data['alineacion_servicios'] : ($oldData['alineacion_servicios'] ?? 'left');
        $tipo_calendario = isset($data['tipo_calendario']) ? $data['tipo_calendario'] : ($oldData['tipo_calendario'] ?? 'clasico');
        
        $texto_local = isset($data['texto_local']) ? $data['texto_local'] : ($oldData['texto_local'] ?? '');
        $ubicacion_maps = isset($data['ubicacion_maps']) ? $data['ubicacion_maps'] : ($oldData['ubicacion_maps'] ?? '');
        $cursos_html = isset($data['cursos_html']) ? $data['cursos_html'] : ($oldData['cursos_html'] ?? '');
        $cursos_json = isset($data['cursos_json']) ? $data['cursos_json'] : ($oldData['cursos_json'] ?? '[]');
        $profesionales_json = isset($data['profesionales_json']) ? $data['profesionales_json'] : ($oldData['profesionales_json'] ?? '[]');
        $hora_descanso_inicio = isset($data['hora_descanso_inicio']) ? $data['hora_descanso_inicio'] : ($oldData['hora_descanso_inicio'] ?? '');
        $hora_descanso_fin = isset($data['hora_descanso_fin']) ? $data['hora_descanso_fin'] : ($oldData['hora_descanso_fin'] ?? '');
        $dias_trabajo = isset($data['dias_trabajo']) ? $data['dias_trabajo'] : ($oldData['dias_trabajo'] ?? '1,2,3,4,5,6');
        $metodos_pago = isset($data['metodos_pago']) ? $data['metodos_pago'] : ($oldData['metodos_pago'] ?? '');
        $limite_eliminacion_dias = isset($data['limite_eliminacion_dias']) ? (int)$data['limite_eliminacion_dias'] : ($oldData['limite_eliminacion_dias'] ?? 0);
        $colores_extra_json = isset($data['colores_extra_json']) ? $data['colores_extra_json'] : ($oldData['colores_extra_json'] ?? '{}');
        $horarios_detallados_json = isset($data['horarios_detallados_json']) ? $data['horarios_detallados_json'] : ($oldData['horarios_detallados_json'] ?? '{}');
        $usar_fondo_degrade = isset($data['usar_fondo_degrade']) ? (int)$data['usar_fondo_degrade'] : (isset($oldData['usar_fondo_degrade']) ? (int)$oldData['usar_fondo_degrade'] : 1);
        $notificaciones_email = isset($data['notificaciones_email']) ? (int)$data['notificaciones_email'] : (isset($oldData['notificaciones_email']) ? (int)$oldData['notificaciones_email'] : 1);
        $primer_dia_semana = isset($data['primer_dia_semana']) ? (int)$data['primer_dia_semana'] : (isset($oldData['primer_dia_semana']) ? (int)$oldData['primer_dia_semana'] : 1);
        $datos_transferencia = isset($data['datos_transferencia']) ? trim($data['datos_transferencia']) : ($oldData['datos_transferencia'] ?? '');
        $porcentaje_sena = isset($data['porcentaje_sena']) ? max(1, min(100, (int)$data['porcentaje_sena'])) : (isset($oldData['porcentaje_sena']) ? (int)$oldData['porcentaje_sena'] : 50);
        $modo_reservas = isset($data['modo_reservas']) ? trim($data['modo_reservas']) : ($oldData['modo_reservas'] ?? 'libre');
        $auto_renovar_vencimiento = isset($data['auto_renovar_vencimiento']) ? trim($data['auto_renovar_vencimiento']) : ($oldData['auto_renovar_vencimiento'] ?? 'si');
        $reserva_sena_1h = isset($data['reserva_sena_1h']) ? (int)$data['reserva_sena_1h'] : (isset($oldData['reserva_sena_1h']) ? (int)$oldData['reserva_sena_1h'] : 0);
        $whatsapp_comprobante = isset($data['whatsapp_comprobante']) ? trim($data['whatsapp_comprobante']) : ($oldData['whatsapp_comprobante'] ?? '');
        $enviar_msj_automaticos = isset($data['enviar_msj_automaticos']) ? (int)$data['enviar_msj_automaticos'] : (isset($oldData['enviar_msj_automaticos']) ? (int)$oldData['enviar_msj_automaticos'] : 0);
        $usar_cupones_descuento = isset($data['usar_cupones_descuento']) ? (int)$data['usar_cupones_descuento'] : (isset($oldData['usar_cupones_descuento']) ? (int)$oldData['usar_cupones_descuento'] : 0);
        $cupon_descuento_pct = isset($data['cupon_descuento_pct']) ? max(1, min(100, (int)$data['cupon_descuento_pct'])) : (isset($oldData['cupon_descuento_pct']) ? (int)$oldData['cupon_descuento_pct'] : 10);
        $cupon_duracion_horas = isset($data['cupon_duracion_horas']) ? max(1, (int)$data['cupon_duracion_horas']) : (isset($oldData['cupon_duracion_horas']) ? (int)$oldData['cupon_duracion_horas'] : 24);
        $dias_retorno_clientes = isset($data['dias_retorno_clientes']) ? max(1, (int)$data['dias_retorno_clientes']) : (isset($oldData['dias_retorno_clientes']) ? (int)$oldData['dias_retorno_clientes'] : 30);
        $permitir_acumular_cupones = isset($data['permitir_acumular_cupones']) ? (int)$data['permitir_acumular_cupones'] : (isset($oldData['permitir_acumular_cupones']) ? (int)$oldData['permitir_acumular_cupones'] : 0);
        $email_resumen_diario = isset($data['email_resumen_diario']) ? (int)$data['email_resumen_diario'] : (isset($oldData['email_resumen_diario']) ? (int)$oldData['email_resumen_diario'] : 1);
        $email_recordatorio_anticipacion = isset($data['email_recordatorio_anticipacion']) ? (int)$data['email_recordatorio_anticipacion'] : (isset($oldData['email_recordatorio_anticipacion']) ? (int)$oldData['email_recordatorio_anticipacion'] : 2);
        $email_notif_inmediata = isset($data['email_notif_inmediata']) ? (int)$data['email_notif_inmediata'] : (isset($oldData['email_notif_inmediata']) ? (int)$oldData['email_notif_inmediata'] : 1);
        $email_listado_clases = isset($data['email_listado_clases']) ? (int)$data['email_listado_clases'] : (isset($oldData['email_listado_clases']) ? (int)$oldData['email_listado_clases'] : 1);
        $email_listado_clases_min = isset($data['email_listado_clases_min']) ? max(5, min(240, (int)$data['email_listado_clases_min'])) : (isset($oldData['email_listado_clases_min']) ? (int)$oldData['email_listado_clases_min'] : 30);
        
        $stmtPlanCheck = $pdo->prepare("SELECT plan FROM negocios WHERE id = ?");
        $stmtPlanCheck->execute([$id_negocio]);
        $planActualNegocio = strtolower($stmtPlanCheck->fetchColumn() ?: 'basico');
        $isPlanPremium = (strpos($planActualNegocio, 'premium') !== false || strpos($planActualNegocio, 'completo') !== false);
        if (!$isPlanPremium) {
            $modo_reservas = 'libre';
        }
        if ($modo_reservas === 'cupos_alumnos') {
            $turnos_simultaneos = 'si';
        }
        
        $stmt = $pdo->prepare("INSERT INTO configuracion_web 
            (id_negocio, color_primario, color_secundario, color_primario_web, color_secundario_web, color_fondo, colores_extra_json, url_logo, fondo, mensaje_bienvenida, subtitulo, whatsapp_contacto, instagram_url, hora_apertura, hora_cierre, intervalo_turnos, tiempo_entre_turnos, turnos_simultaneos, confirmacion_automatica, anticipacion_turno_min, anticipacion_cupos_min, alineacion_servicios, tipo_calendario, texto_local, ubicacion_maps, cursos_html, cursos_json, profesionales_json, hora_descanso_inicio, hora_descanso_fin, dias_trabajo, metodos_pago, limite_eliminacion_dias, horarios_detallados_json, usar_fondo_degrade, primer_dia_semana, datos_transferencia, porcentaje_sena, notificaciones_email, modo_reservas, auto_renovar_vencimiento, reserva_sena_1h, whatsapp_comprobante, enviar_msj_automaticos, usar_cupones_descuento, cupon_descuento_pct, cupon_duracion_horas, dias_retorno_clientes, permitir_acumular_cupones, email_resumen_diario, email_recordatorio_anticipacion, email_notif_inmediata, email_listado_clases, email_listado_clases_min) 
            VALUES (:id_negocio, :c_pri, :c_sec, :c_p_web, :c_s_web, :c_bg, :c_extra, :logo, :fondo, :msg, :subtitulo, :wpp, :ig, :h_open, :h_close, :intervalo, :tiempo_entre, :simultaneos, :conf_auto, :anticipacion, :anticipacion_cupos, :align, :tipo_cal, :txt_local, :maps, :cursos_h, :cursos_j, :profs, :h_d_inicio, :h_d_fin, :d_trabajo, :metodos_pago, :limite_elim, :h_detallados, :u_degrade, :p_dia, :datos_trans, :pct_sena, :notif_email, :modo_res, :auto_renovar, :res_sena_1h, :wpp_comp, :env_msj_auto, :usar_cupones, :cup_pct, :cup_dur, :dias_retorno, :p_acum, :em_res, :em_antic, :em_inmed, :em_clases, :em_clases_min) 
            ON DUPLICATE KEY UPDATE 
            color_primario = :c_pri, color_secundario = :c_sec, color_primario_web = :c_p_web, color_secundario_web = :c_s_web, color_fondo = :c_bg, colores_extra_json = :c_extra, url_logo = :logo, fondo = :fondo, mensaje_bienvenida = :msg, subtitulo = :subtitulo, whatsapp_contacto = :wpp, instagram_url = :ig, hora_apertura = :h_open, hora_cierre = :h_close, intervalo_turnos = :intervalo, tiempo_entre_turnos = :tiempo_entre, turnos_simultaneos = :simultaneos, confirmacion_automatica = :conf_auto, anticipacion_turno_min = :anticipacion, anticipacion_cupos_min = :anticipacion_cupos, alineacion_servicios = :align, tipo_calendario = :tipo_cal, texto_local = :txt_local, ubicacion_maps = :maps, cursos_html = :cursos_h, cursos_json = :cursos_j, profesionales_json = :profs, hora_descanso_inicio = :h_d_inicio, hora_descanso_fin = :h_d_fin, dias_trabajo = :d_trabajo, metodos_pago = :metodos_pago, limite_eliminacion_dias = :limite_elim, horarios_detallados_json = :h_detallados, usar_fondo_degrade = :u_degrade, primer_dia_semana = :p_dia, datos_transferencia = :datos_trans, porcentaje_sena = :pct_sena, notificaciones_email = :notif_email, modo_reservas = :modo_res, auto_renovar_vencimiento = :auto_renovar, reserva_sena_1h = :res_sena_1h, whatsapp_comprobante = :wpp_comp, enviar_msj_automaticos = :env_msj_auto, usar_cupones_descuento = :usar_cupones, cupon_descuento_pct = :cup_pct, cupon_duracion_horas = :cup_dur, dias_retorno_clientes = :dias_retorno, permitir_acumular_cupones = :p_acum, email_resumen_diario = :em_res, email_recordatorio_anticipacion = :em_antic, email_notif_inmediata = :em_inmed, email_listado_clases = :em_clases, email_listado_clases_min = :em_clases_min");
            
        $stmt->execute([
            'id_negocio' => $id_negocio, 'c_pri' => $color_primario, 'c_sec' => $color_secundario, 'c_p_web' => $color_primario_web, 'c_s_web' => $color_secundario_web,
            'c_bg' => $color_fondo, 'c_extra' => $colores_extra_json, 'logo' => $url_logo, 'fondo' => $url_fondo, 'msg' => $mensaje_bienvenida, 'subtitulo' => $subtitulo, 'wpp' => $whatsapp_contacto, 'ig' => $instagram_url, 'h_open' => $hora_apertura, 'h_close' => $hora_cierre, 'intervalo' => $intervalo_turnos, 'tiempo_entre' => $tiempo_entre_turnos, 'simultaneos' => $turnos_simultaneos, 'conf_auto' => $confirmacion_automatica, 'anticipacion' => $anticipacion_turno_min, 'anticipacion_cupos' => $anticipacion_cupos_min, 'align' => $alineacion_servicios, 'tipo_cal' => $tipo_calendario, 'txt_local' => $txt_local, 'maps' => $ubicacion_maps, 'cursos_h' => $cursos_html, 'cursos_j' => $cursos_json, 'profs' => $profesionales_json, 'h_d_inicio' => $hora_descanso_inicio, 'h_d_fin' => $hora_descanso_fin, 'd_trabajo' => $dias_trabajo, 'metodos_pago' => $metodos_pago, 'limite_elim' => $limite_eliminacion_dias, 'h_detallados' => $horarios_detallados_json, 'u_degrade' => $usar_fondo_degrade, 'p_dia' => $primer_dia_semana, 'datos_trans' => $datos_transferencia, 'pct_sena' => $porcentaje_sena, 'notif_email' => $notificaciones_email, 'modo_res' => $modo_reservas, 'auto_renovar' => $auto_renovar_vencimiento, 'res_sena_1h' => $reserva_sena_1h, 'wpp_comp' => $whatsapp_comprobante, 'env_msj_auto' => $enviar_msj_automaticos, 'usar_cupones' => $usar_cupones_descuento, 'cup_pct' => $cupon_descuento_pct, 'cup_dur' => $cupon_duracion_horas, 'dias_retorno' => $dias_retorno_clientes, 'p_acum' => $permitir_acumular_cupones, 'em_res' => $email_resumen_diario, 'em_antic' => $email_recordatorio_anticipacion, 'em_inmed' => $email_notif_inmediata, 'em_clases' => $email_listado_clases, 'em_clases_min' => $email_listado_clases_min
        ]);

        $response = ['success' => true];
        if ($url_logo) $response['logoUrl'] = $url_logo;
        if ($url_fondo) $response['fondoUrl'] = $url_fondo;
        if (ob_get_length()) ob_clean();
        echo json_encode($response);
    } catch (PDOException $e) {
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => false, 'error' => 'Error al guardar la configuración: ' . $e->getMessage()]);
    }
    exit;
}

if (ob_get_length()) ob_clean();
echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
?>