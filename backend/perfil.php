<?php
ob_start();
ini_set('display_errors', 0);
try {
    require_once __DIR__ . '/conexion.php';
    header('Content-Type: application/json; charset=utf-8');

    // Auto-migración para garantizar la existencia de la columna subdominio
    try { 
        $pdo->query("SELECT subdominio FROM negocios LIMIT 1"); 
    } catch(Throwable $eSub) { 
        try { 
            $pdo->exec("ALTER TABLE negocios ADD COLUMN subdominio VARCHAR(100) DEFAULT NULL"); 
        } catch(Throwable $exSub) {} 
    }

    // Verificación de sesión con auto-instanciación aislada para el entorno Demo
    if (!isset($_SESSION['user_id']) || !isset($_SESSION['id_negocio'])) {
        $isDemoContext = (isset($_SESSION['is_demo']) && $_SESSION['is_demo'] === true) || 
                         (isset($_GET['n']) && strpos(strtolower($_GET['n']), 'demo') === 0);
        
        if ($isDemoContext) {
            try {
                // Crear un entorno Demo totalmente aislado e individual para esta sesión
                $token = substr(md5(session_id() . microtime() . rand(1000, 9999)), 0, 8);
                $emailDemo = 'demo_' . $token . '@agendatina.site';
                $rutaDemo = 'demo-' . $token;
                $hash = password_hash('demo1234', PASSWORD_DEFAULT);
                
                $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, role, fecha_creacion) VALUES ('Agendatina DEMO', ?, ?, 'admin', NOW())")->execute([$emailDemo, $hash]);
                $newUserId = $pdo->lastInsertId();
                
                $pdo->prepare("INSERT INTO negocios (nombre_fantasia, ruta, plan, max_profesionales, estado_pago, fecha_alta) VALUES ('Agendatina', ?, 'Premium', 5, 'activo', NOW())")->execute([$rutaDemo]);
                $newNegocioId = $pdo->lastInsertId();
                
                $pdo->prepare("INSERT INTO personal_negocio (id_negocio, id_usuario, rol_en_local) VALUES (?, ?, 'admin')")->execute([$newNegocioId, $newUserId]);

                require_once __DIR__ . '/helpers/demo_helper.php';
                asegurarDatosDemo($pdo, $newNegocioId);

                $_SESSION['user_id'] = $newUserId;
                $_SESSION['id_negocio'] = $newNegocioId;
                $_SESSION['nombre_completo'] = 'Agendatina DEMO';
                $_SESSION['nombre_negocio'] = 'Agendatina';
                $_SESSION['ruta_negocio'] = $rutaDemo;
                $_SESSION['rol_en_local'] = 'admin';
                $_SESSION['is_demo'] = true;
            } catch(Throwable $eAuto) {
                error_log("Error al auto-crear sesión demo en perfil.php: " . $eAuto->getMessage());
            }
        }
    }

    if (isset($_GET['action']) && $_GET['action'] === 'check_ruta_public') {
        $rutaCheck = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($_GET['ruta'] ?? '')));
        $rutaCheck = trim($rutaCheck, '-');
        if (empty($rutaCheck) || strlen($rutaCheck) < 3) {
            echo json_encode(['success' => true, 'available' => false, 'reason' => 'Mínimo 3 caracteres']);
            exit;
        }
        $stmtCheck = $pdo->prepare("SELECT id FROM negocios WHERE LOWER(TRIM(ruta)) = ? OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = ?) LIMIT 1");
        $stmtCheck->execute([$rutaCheck, $rutaCheck]);
        $exists = (bool)$stmtCheck->fetch();
        echo json_encode(['success' => true, 'available' => !$exists]);
        exit;
    }

    // Si hay user_id en sesión pero id_negocio quedó vacío o desincronizado, recuperarlo desde personal_negocio
    require_once __DIR__ . '/helpers/permisos_helper.php';
    asegurarVerificacionProfesionalesPendiente($pdo);
    if (isset($_SESSION['user_id']) && empty($_SESSION['id_negocio'])) {
        sincronizarPermisosSesion($pdo, null, $_SESSION['user_id']);
    }

    if (!isset($_SESSION['user_id']) || empty($_SESSION['id_negocio'])) {
        session_write_close();
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => false, 'error' => 'No autorizado. Inicia sesión.']);
        exit;
    }

    $id_usuario = (int)$_SESSION['user_id'];
    $ctxPerfil = sincronizarPermisosSesion($pdo, (int)$_SESSION['id_negocio'], $id_usuario);
    $id_negocio = (int)$ctxPerfil['id_negocio'];
    $userRole = $ctxPerfil['rol_en_local'];
    $_SESSION['rol_en_local'] = $userRole;

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (isset($_GET['action']) && $_GET['action'] === 'check_ruta') {
            $rutaCheck = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($_GET['ruta'] ?? '')));
            if (empty($rutaCheck) || strlen($rutaCheck) < 3) {
                echo json_encode(['success' => true, 'available' => false, 'reason' => 'Mínimo 3 caracteres']);
                exit;
            }

            // Verificar si es la propia dirección actual del negocio
            $stmtOwn = $pdo->prepare("SELECT id FROM negocios WHERE id = ? AND (LOWER(TRIM(ruta)) = ? OR LOWER(TRIM(subdominio)) = ?)");
            $stmtOwn->execute([$id_negocio, $rutaCheck, $rutaCheck]);
            $isOwn = (bool)$stmtOwn->fetch();

            if ($isOwn) {
                echo json_encode(['success' => true, 'available' => true, 'is_own' => true]);
                exit;
            }

            // Verificar si esta dirección exacta está siendo ocupada por OTRO negocio
            $stmtCheck = $pdo->prepare("SELECT id FROM negocios WHERE (LOWER(TRIM(ruta)) = ? OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = ?)) AND id != ?");
            $stmtCheck->execute([$rutaCheck, $rutaCheck, $id_negocio]);
            $exists = (bool)$stmtCheck->fetch();

            echo json_encode(['success' => true, 'available' => !$exists, 'is_own' => false]);
            exit;
        }

        // Obtener datos de usuario
        try { $pdo->query("SELECT email_verificado FROM usuarios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE usuarios ADD COLUMN email_verificado TINYINT DEFAULT 0"); } catch(Throwable $ex) {} }

        $stmtU = $pdo->prepare("SELECT nombre_completo, email, email_verificado FROM usuarios WHERE id = ?");
        $stmtU->execute([$id_usuario]);
        $user = $stmtU->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            $user['rol'] = $userRole;
            $user['rol_en_local'] = $userRole;
            $user['permisos'] = $ctxPerfil['permisos'];
            $_SESSION['permisos'] = $user['permisos'];
        }

        // Auto-Migración para contador mensual de WhatsApp y Descuentos por negocio
        try { $pdo->query("SELECT wpp_enviados_mes FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN wpp_enviados_mes INT DEFAULT 0"); } catch(Throwable $ex) {} }
        
        try { $pdo->query("SELECT mes_wpp_contador FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN mes_wpp_contador VARCHAR(7) DEFAULT NULL"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT codigo_descuento FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN codigo_descuento VARCHAR(50) DEFAULT NULL"); } catch(Throwable $ex) {} }
        
        try { $pdo->query("SELECT precio_pactado FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN precio_pactado DECIMAL(10,2) DEFAULT NULL"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT fecha_precio_pactado FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN fecha_precio_pactado DATETIME DEFAULT CURRENT_TIMESTAMP"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT aviso_cambio_precio FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN aviso_cambio_precio TINYINT(1) DEFAULT 0"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT descuento_aplicado_pct FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN descuento_aplicado_pct INT DEFAULT 0"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT motivo_rechazo_pago FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN motivo_rechazo_pago TEXT DEFAULT NULL"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT rubro FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN rubro VARCHAR(100) DEFAULT NULL"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT cuestionario_completado FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_completado TINYINT(1) DEFAULT 0"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT cuestionario_json FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_json LONGTEXT DEFAULT NULL"); } catch(Throwable $ex) {} }

        try { $pdo->query("SELECT cuestionario_fecha FROM negocios LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE negocios ADD COLUMN cuestionario_fecha DATETIME DEFAULT NULL"); } catch(Throwable $ex) {} }

        // Reseteo mensual automático si cambió el mes (YYYY-MM)
        $currentMonthStr = date('Y-m');
        $stmtN = $pdo->prepare("SELECT id, nombre_fantasia, ruta, plan, max_profesionales, estado_pago, ultimo_pago, fecha_alta, dias_prueba, comprobante, wpp_enviados_mes, mes_wpp_contador, codigo_descuento, descuento_aplicado_pct, precio_pactado, fecha_precio_pactado, aviso_cambio_precio, motivo_rechazo_pago, rubro, COALESCE(cuestionario_completado, 0) AS cuestionario_completado, cuestionario_json, cuestionario_fecha FROM negocios WHERE id = ?");
        $stmtN->execute([$id_negocio]);
        $business = $stmtN->fetch(PDO::FETCH_ASSOC);

        // Si es un usuario Demo pero la cuenta expiró o no se encontró en la BD clonada, recrear entorno aislado para esta sesión
        if ((!$user || !$business) && (isset($_SESSION['is_demo']) && $_SESSION['is_demo'] === true || isset($_GET['n']) && strpos(strtolower($_GET['n']), 'demo') === 0)) {
            try {
                $token = substr(md5(session_id() . microtime() . rand(1000, 9999)), 0, 8);
                $emailDemo = 'demo_' . $token . '@agendatina.site';
                $rutaDemo = 'demo-' . $token;
                $hash = password_hash('demo1234', PASSWORD_DEFAULT);
                
                $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password, role, fecha_creacion) VALUES ('Agendatina DEMO', ?, ?, 'admin', NOW())")->execute([$emailDemo, $hash]);
                $newUserId = $pdo->lastInsertId();
                
                $pdo->prepare("INSERT INTO negocios (nombre_fantasia, ruta, plan, max_profesionales, estado_pago, fecha_alta) VALUES ('Agendatina', ?, 'Premium', 5, 'activo', NOW())")->execute([$rutaDemo]);
                $newNegocioId = $pdo->lastInsertId();
                
                $pdo->prepare("INSERT INTO personal_negocio (id_negocio, id_usuario, rol_en_local) VALUES (?, ?, 'admin')")->execute([$newNegocioId, $newUserId]);
                
                $_SESSION['user_id'] = $newUserId;
                $_SESSION['id_negocio'] = $newNegocioId;
                $_SESSION['nombre_completo'] = 'Agendatina DEMO';
                $_SESSION['nombre_negocio'] = 'Agendatina';
                $_SESSION['ruta_negocio'] = $rutaDemo;
                $_SESSION['rol_en_local'] = 'admin';
                $_SESSION['is_demo'] = true;

                $id_usuario = $newUserId;
                $id_negocio = $newNegocioId;

                $stmtU->execute([$newUserId]);
                $user = $stmtU->fetch(PDO::FETCH_ASSOC);
                $stmtN->execute([$newNegocioId]);
                $business = $stmtN->fetch(PDO::FETCH_ASSOC);
            } catch(Throwable $eFallback) {
                error_log("Error en recreación demo en perfil.php: " . $eFallback->getMessage());
            }
        }

        if ($business) {
            if (!empty($business['plan'])) {
                $_SESSION['plan'] = $business['plan'];
            }
            $rutaLower = strtolower(trim((string)($business['ruta'] ?? '')));
            $isBusinessDemo = ($rutaLower === 'demo' || strpos($rutaLower, 'demo-') === 0);

            if ($isBusinessDemo) {
                $_SESSION['is_demo'] = true;
                require_once __DIR__ . '/helpers/demo_helper.php';
                asegurarDatosDemo($pdo, $id_negocio);
            } else {
                // Limpiar bandera demo de sesión si el negocio activo es real
                unset($_SESSION['is_demo']);

                // Auto-reparación si una sesión demo previa contaminó este negocio real
                try {
                    $realNombre = trim((string)($business['nombre_fantasia'] ?? ''));
                    if ($realNombre !== '' && strcasecmp($realNombre, 'Agendatina') !== 0 && strcasecmp($realNombre, 'Agendatina Studio') !== 0) {
                        $pdo->prepare("UPDATE configuracion_web SET mensaje_bienvenida = ? WHERE id_negocio = ? AND mensaje_bienvenida = 'Agendatina Studio'")
                            ->execute([$realNombre, $id_negocio]);
                        try {
                            $pdo->prepare("UPDATE configuracion_web SET titulo = ? WHERE id_negocio = ? AND titulo = 'Agendatina Studio'")
                                ->execute([$realNombre, $id_negocio]);
                        } catch (Throwable $eColTit) {}
                    }
                    // Desvincular emails de demo del equipo real si hubieran quedado mezclados
                    $pdo->prepare("
                        DELETE pn FROM personal_negocio pn
                        JOIN usuarios u ON pn.id_usuario = u.id
                        WHERE pn.id_negocio = ?
                          AND (
                              u.email IN ('valentina.demo@agendatina.site', 'camila.demo@agendatina.site', 'marcos.demo@agendatina.site', 'demo@agendatina.site')
                              OR u.email LIKE 'demo_%@agendatina.site'
                          )
                    ")->execute([$id_negocio]);
                } catch (Throwable $eRepairReal) {}
            }

            if ($business['mes_wpp_contador'] !== $currentMonthStr) {
                try {
                    $pdo->prepare("UPDATE negocios SET wpp_enviados_mes = 0, mes_wpp_contador = ? WHERE id = ?")->execute([$currentMonthStr, $id_negocio]);
                    $business['wpp_enviados_mes'] = 0;
                    $business['mes_wpp_contador'] = $currentMonthStr;
                } catch(Throwable $eUp) {}
            }

            // Límite de profesionales contratados para este negocio (max_profesionales)
            $profCount = max(1, (int)($business['max_profesionales'] ?? 1));
            try {
                $stmtProf = $pdo->prepare("SELECT COUNT(*) FROM personal_negocio WHERE id_negocio = ?");
                $stmtProf->execute([$id_negocio]);
                $cargadosCount = (int)$stmtProf->fetchColumn();
                if ($cargadosCount > $profCount) {
                    $profCount = $cargadosCount;
                }
            } catch(Throwable $eProf) {}

            $planLower = strtolower($business['plan'] ?? 'basico');
            $isBasic = strpos($planLower, 'básico') !== false || strpos($planLower, 'basico') !== false || strpos($planLower, 'simple') !== false;
            $isPremium = strpos($planLower, 'premium') !== false || strpos($planLower, 'completo') !== false;
            
            $extraProfs = max(0, $profCount - 1);
            $wppBase = $isBasic ? 0 : ($isPremium ? 100 : 50);
            $wppBonus = $isBasic ? 0 : ($extraProfs * 10);
            $wppLimiteTotal = $wppBase + $wppBonus;
            $wppUsados = (int)($business['wpp_enviados_mes'] ?? 0);
            $wppExcedentes = max(0, $wppUsados - $wppLimiteTotal);
            $wppCostoExtra = $wppExcedentes * 60;

            $business['wpp_stats'] = [
                'habilitado' => !$isBasic,
                'plan' => $business['plan'] ?? 'Básico',
                'profesionales_count' => $profCount,
                'extra_profesionales' => $extraProfs,
                'base' => $wppBase,
                'bonus' => $wppBonus,
                'limite_total' => $wppLimiteTotal,
                'usados' => $wppUsados,
                'excedentes' => $wppExcedentes,
                'costo_extra_ars' => $wppCostoExtra
            ];

            // Cálculo de precio pactado (congelado) vs precio vigente de plataforma
            $precioVigenteSistema = 8889.0;
            $alumnosTotalesNegocio = 0;
            if ($isPremium) {
                try {
                    $stmtAluCnt = $pdo->prepare("SELECT COUNT(*) FROM clientes_negocio WHERE id_negocio = ?");
                    $stmtAluCnt->execute([$id_negocio]);
                    $alumnosTotalesNegocio = (int)$stmtAluCnt->fetchColumn();
                } catch(Throwable $eAluCnt) {}
            }
            $alumnosIncluidosPrem = 100;
            $alumnosExtraVig = 0;
            $descAlumnosExtraPct = 0;
            $costoAlumnosExtraPrem = 0;
            try {
                $stmtGlobal = $pdo->query("SELECT precio_basico, precio_intermedio, precio_premium, descuento_porcentaje, descuento_hasta, COALESCE(alumnos_incluidos_premium, 100) AS alumnos_incluidos_premium, COALESCE(precio_alumno_extra_premium, 1000) AS precio_alumno_extra_premium, COALESCE(prem_desc_100_200, 20) AS prem_desc_100_200, COALESCE(prem_desc_300_400, 30) AS prem_desc_300_400, COALESCE(prem_desc_400_500, 40) AS prem_desc_400_500, COALESCE(prem_desc_500_600, 50) AS prem_desc_500_600 FROM configuracion_global ORDER BY id ASC LIMIT 1");
                $cfgG = $stmtGlobal ? $stmtGlobal->fetch(PDO::FETCH_ASSOC) : null;
                if ($isPremium) {
                    $rawPremVig = ($cfgG && !empty($cfgG['precio_premium']) && round((float)$cfgG['precio_premium']) != 16667)
                        ? (float)$cfgG['precio_premium']
                        : 35000.0;
                    $discVigPrem = isset($cfgG['descuento_porcentaje']) ? (int)$cfgG['descuento_porcentaje'] : 10;
                    if (!empty($cfgG['descuento_hasta']) && strtotime($cfgG['descuento_hasta']) < time()) {
                        $discVigPrem = 0;
                    }
                    $basePremVig = round($rawPremVig * (100 - $discVigPrem) / 100);
                    $alumnosIncluidosPrem = ($cfgG && !empty($cfgG['alumnos_incluidos_premium'])) ? (int)$cfgG['alumnos_incluidos_premium'] : 100;
                    $unitExtraVig = ($cfgG && isset($cfgG['precio_alumno_extra_premium'])) ? (float)$cfgG['precio_alumno_extra_premium'] : 1000.0;
                    $alumnosExtraVig = max(0, $alumnosTotalesNegocio - $alumnosIncluidosPrem);
                    if ($alumnosExtraVig > 0) {
                        if ($alumnosTotalesNegocio >= 500) $descAlumnosExtraPct = (int)($cfgG['prem_desc_500_600'] ?? 50);
                        elseif ($alumnosTotalesNegocio >= 400) $descAlumnosExtraPct = (int)($cfgG['prem_desc_400_500'] ?? 40);
                        elseif ($alumnosTotalesNegocio >= 300) $descAlumnosExtraPct = (int)($cfgG['prem_desc_300_400'] ?? 30);
                        else $descAlumnosExtraPct = (int)($cfgG['prem_desc_100_200'] ?? 20);
                        $descAlumnosExtraPct = min(50, max(0, $descAlumnosExtraPct));
                    }
                    $unitFinalVig = round($unitExtraVig * (100 - $descAlumnosExtraPct) / 100);
                    $costoAlumnosExtraPrem = round($alumnosExtraVig * $unitFinalVig);
                    $precioVigenteSistema = round($basePremVig + $costoAlumnosExtraPrem);
                } elseif ($cfgG) {
                    if (!$isBasic) {
                        $rawVigente = (float)($cfgG['precio_intermedio'] ?? 11111);
                    } else {
                        $rawVigente = (float)($cfgG['precio_basico'] ?? 8889);
                    }

                    $discVig = isset($cfgG['descuento_porcentaje']) ? (int)$cfgG['descuento_porcentaje'] : 10;
                    if (!empty($cfgG['descuento_hasta']) && strtotime($cfgG['descuento_hasta']) < time()) {
                        $discVig = 0;
                    }
                    $pUnoVig = round($rawVigente * (100 - $discVig) / 100);
                    if ($profCount === 1) {
                        $precioVigenteSistema = $pUnoVig;
                    } else {
                        $volDisc = min(50, $profCount * 5); // 5% por profesional
                        $precioVigenteSistema = round(($pUnoVig * $profCount) * (1 - $volDisc / 100));
                    }
                }
            } catch(Throwable $eGl) {}

            $business['alumnos_totales'] = $alumnosTotalesNegocio;
            $business['alumnos_incluidos_premium'] = $alumnosIncluidosPrem;
            $business['alumnos_extra_premium'] = $alumnosExtraVig;
            $business['descuento_alumnos_extra_pct'] = $descAlumnosExtraPct;
            $business['costo_alumnos_extra_premium'] = $costoAlumnosExtraPrem;

            if ($business['precio_pactado'] === null || (float)$business['precio_pactado'] <= 0) {
                $business['precio_pactado'] = $precioVigenteSistema;
                try {
                    $pdo->prepare("UPDATE negocios SET precio_pactado = ?, fecha_precio_pactado = NOW() WHERE id = ?")->execute([$precioVigenteSistema, $id_negocio]);
                } catch(Throwable $eUpP) {}
            } else {
                $business['precio_pactado'] = (float)$business['precio_pactado'];
            }

            $business['precio_vigente_sistema'] = (float)$precioVigenteSistema;
            $business['hay_subida_precio'] = ($business['precio_vigente_sistema'] > $business['precio_pactado']);

            $bRutaLow = strtolower(trim((string)($business['ruta'] ?? '')));
            $business['is_demo'] = ($bRutaLow === 'demo' || strpos($bRutaLow, 'demo-') === 0);
        }

        if (!$user || !$business) {
            session_write_close();
            echo json_encode(['success' => false, 'error' => 'No autorizado. Inicia sesión nuevamente.']);
            exit;
        }

        // Obtener configuración web
        try {
            $stmtC = $pdo->prepare("SELECT color_primario, color_secundario, color_fondo, colores_extra_json FROM configuracion_web WHERE id_negocio = ?");
            $stmtC->execute([$id_negocio]);
            $config = $stmtC->fetch(PDO::FETCH_ASSOC);
        } catch(Throwable $e) { $config = null; }

        if (!$config) {
            $config = [
                'color_primario' => '#d11149',
                'color_secundario' => '#fc8712',
                'color_fondo' => '#ffffff',
                'colores_extra_json' => null
            ];
        } else {
            if (empty($config['color_primario'])) $config['color_primario'] = '#d11149';
            if (empty($config['color_secundario'])) $config['color_secundario'] = '#fc8712';
        }

        // Notificaciones
        try { $pdo->query("SELECT id FROM notificaciones LIMIT 1"); } 
        catch(Throwable $e) { 
            try { $pdo->exec("CREATE TABLE notificaciones (id INT AUTO_INCREMENT PRIMARY KEY, id_negocio INT NULL, titulo VARCHAR(255), mensaje TEXT, fecha DATETIME DEFAULT CURRENT_TIMESTAMP)"); } catch(Throwable $ex) {}
        }
        try { $pdo->query("SELECT metadata_json FROM notificaciones LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE notificaciones ADD COLUMN metadata_json TEXT DEFAULT NULL"); } catch(Throwable $ex) {} }
        try { $pdo->query("SELECT rol_destino FROM notificaciones LIMIT 1"); } 
        catch(Throwable $e) { try { $pdo->exec("ALTER TABLE notificaciones ADD COLUMN rol_destino VARCHAR(50) DEFAULT 'todos'"); } catch(Throwable $ex) {} }

        $notificaciones = [];
        try {
            if ($userRole === 'admin') {
                $stmtNotif = $pdo->prepare("SELECT * FROM notificaciones WHERE id_negocio = ? OR id_negocio IS NULL ORDER BY fecha DESC LIMIT 25");
            } else {
                $stmtNotif = $pdo->prepare("SELECT * FROM notificaciones WHERE (id_negocio = ? OR id_negocio IS NULL) AND (rol_destino IS NULL OR rol_destino = 'todos' OR rol_destino = 'profesional') ORDER BY fecha DESC LIMIT 25");
            }
            $stmtNotif->execute([$id_negocio]);
            $notificaciones = $stmtNotif->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch(Throwable $eNotif) {}

        session_write_close();
        if (ob_get_length()) ob_clean();
        echo json_encode(['success' => true, 'id_negocio' => (int)$id_negocio, 'user' => $user, 'business' => $business, 'config' => $config, 'notificaciones' => $notificaciones]);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $contentType = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
        if (strpos($contentType, 'application/json') !== false) {
            $data = json_decode(file_get_contents('php://input'), true);
        } else {
            $data = $_POST;
        }

        $nombre = trim($data['nombre'] ?? '');
        $nombre_fantasia = trim($data['nombre_fantasia'] ?? '');
        $password = $data['password'] ?? '';
        $rutaRaw = $data['ruta'] ?? $data['subdominio'] ?? '';
        $ruta = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($rutaRaw)));
        $color_primario = $data['color_primario'] ?? null;
        $color_secundario = $data['color_secundario'] ?? null;
        $color_fondo = $data['color_fondo'] ?? null;
        $colores_extra_json = $data['colores_extra_json'] ?? null;

        $pdo->beginTransaction();

        // 1. Actualizar Nombre Completo del Usuario
        if (!empty($nombre)) {
            $pdo->prepare("UPDATE usuarios SET nombre_completo = ? WHERE id = ?")->execute([$nombre, $id_usuario]);
            $_SESSION['nombre_completo'] = $nombre;
        }

        // 2. Actualizar Nombre del Negocio (Solo Administrador)
        if (!empty($nombre_fantasia)) {
            $userRole = $_SESSION['rol_en_local'] ?? 'admin';
            if ($userRole !== 'admin' && (!isset($_SESSION['is_demo']) || $_SESSION['is_demo'] !== true)) {
                throw new Exception("Opción no disponible: Solo el dueño o administrador del negocio puede modificar el nombre del comercio.");
            }
            $pdo->prepare("UPDATE negocios SET nombre_fantasia = ? WHERE id = ?")->execute([$nombre_fantasia, $id_negocio]);
        }

        // 3. Actualizar Contraseña
        if (!empty($password)) {
            if ((isset($_SESSION['is_demo']) && $_SESSION['is_demo'] === true) || (isset($_SESSION['email']) && $_SESSION['email'] === 'demo@agendatina.site')) {
                throw new Exception("Función no disponible en la versión demo.");
            }
            $current_password = $data['current_password'] ?? '';
            if (empty($current_password)) {
                throw new Exception("Para cambiar tu contraseña debes ingresar tu contraseña actual.");
            }
            $stmtCheck = $pdo->prepare("SELECT password FROM usuarios WHERE id = ?");
            $stmtCheck->execute([$id_usuario]);
            $userDb = $stmtCheck->fetch();

            if (!$userDb || !password_verify($current_password, $userDb['password'])) {
                throw new Exception("La contraseña actual ingresada es incorrecta.");
            }

            $hash = password_hash($password, PASSWORD_DEFAULT);
            $pdo->prepare("UPDATE usuarios SET password = ? WHERE id = ?")->execute([$hash, $id_usuario]);
            require_once __DIR__ . '/helpers/notificar_admin_helper.php';
            notificarSuperAdminAlert($pdo, 'Seguridad / Contraseña', "El usuario '{$nombre}' modificó su contraseña de acceso.", $id_negocio);
        }

        // 4. Actualizar Ruta (verificando que sea única si se cambia)
        if (!empty($ruta)) {
            $userRole = $_SESSION['rol_en_local'] ?? 'admin';
            if ($userRole !== 'admin' && (!isset($_SESSION['is_demo']) || $_SESSION['is_demo'] !== true)) {
                throw new Exception("Opción no disponible: Solo el dueño o administrador del negocio puede modificar la dirección web.");
            }

            // Comprobar si ya es su propia ruta registrada
            $stmtOwn = $pdo->prepare("SELECT id FROM negocios WHERE id = ? AND (LOWER(TRIM(ruta)) = ? OR LOWER(TRIM(subdominio)) = ?)");
            $stmtOwn->execute([$id_negocio, $ruta, $ruta]);
            $isOwn = (bool)$stmtOwn->fetch();

            if (!$isOwn) {
                $stmtCheck = $pdo->prepare("SELECT id FROM negocios WHERE (LOWER(TRIM(ruta)) = ? OR (subdominio IS NOT NULL AND subdominio != '' AND LOWER(TRIM(subdominio)) = ?)) AND id != ?");
                $stmtCheck->execute([$ruta, $ruta, $id_negocio]);
                if ($stmtCheck->fetch()) {
                    throw new Exception("La dirección web '$ruta' ya está en uso por otro negocio. Por favor elige otra.");
                }

                $pdo->prepare("UPDATE negocios SET ruta = ?, subdominio = ? WHERE id = ?")->execute([$ruta, $ruta, $id_negocio]);
                $_SESSION['ruta_negocio'] = $ruta;
            }
        }

        // 5. Actualizar Colores de la Web (Solo Administrador del negocio)
        if ($userRole === 'admin' && ($color_primario || $color_secundario || $color_fondo || $colores_extra_json)) {
            $stmtCheckConfig = $pdo->prepare("SELECT id FROM configuracion_web WHERE id_negocio = ?");
            $stmtCheckConfig->execute([$id_negocio]);
            
            if ($stmtCheckConfig->fetch()) {
                $sql = "UPDATE configuracion_web SET ";
                $params = [];
                if ($color_primario) { $sql .= "color_primario = ?, "; $params[] = $color_primario; }
                if ($color_secundario) { $sql .= "color_secundario = ?, "; $params[] = $color_secundario; }
                if ($color_fondo) { $sql .= "color_fondo = ?, "; $params[] = $color_fondo; }
                if ($colores_extra_json) { $sql .= "colores_extra_json = ?, "; $params[] = $colores_extra_json; }
                $sql = rtrim($sql, ', ') . " WHERE id_negocio = ?";
                $params[] = $id_negocio;
                
                $pdo->prepare($sql)->execute($params);
            } else {
                $pdo->prepare("INSERT INTO configuracion_web (id_negocio, color_primario, color_secundario, color_fondo, colores_extra_json) VALUES (?, ?, ?, ?, ?)")
                    ->execute([$id_negocio, $color_primario ?: '#D11149', $color_secundario ?: '#FC8712', $color_fondo ?: '#F8FAFC', $colores_extra_json]);
            }
        }

        $pdo->commit();
        session_write_close();
        echo json_encode(['success' => true, 'message' => 'Perfil y configuración actualizados correctamente.']);
        exit;
    }

} catch (Throwable $t) {
    if (isset($pdo) && $pdo->inTransaction()) {
        try { $pdo->rollBack(); } catch (Throwable $eRb) {}
    }
    error_log("Error en perfil.php: " . $t->getMessage());
    @session_write_close();
    header('Content-Type: application/json; charset=utf-8');
    if (ob_get_length()) ob_clean();
    echo json_encode(['success' => false, 'error' => 'No se pudo procesar la solicitud del perfil debido a un error interno.']);
    exit;
}
?>