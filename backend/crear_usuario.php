<?php
// =========================================================================
// ADVERTENCIA DE SEGURIDAD: 
// Este archivo permite el registro público de nuevos usuarios y negocios.
// Si tu plataforma es privada (solo el SuperAdmin crea cuentas), debes 
// eliminar este archivo o protegerlo con contraseña. Si es público (SaaS), 
// se recomienda encarecidamente añadir validación reCAPTCHA.
// =========================================================================

session_start();
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Método no permitido.']);
    exit;
}

require_once __DIR__ . '/conexion.php';
if (file_exists(__DIR__ . '/phpmailer/Exception.php')) {
    require_once __DIR__ . '/phpmailer/Exception.php';
    require_once __DIR__ . '/phpmailer/PHPMailer.php';
    require_once __DIR__ . '/phpmailer/SMTP.php';
}

// Forzar modo de excepciones para asegurar que el RollBack funcione si algo falla
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$data = json_decode(file_get_contents('php://input'), true);
if (!$data) $data = $_POST;

$nombre_completo = trim($data['nombre_completo'] ?? '');
$email = filter_var(trim($data['email'] ?? ''), FILTER_SANITIZE_EMAIL);
$password = trim($data['password'] ?? '');
$nombre_fantasia = trim($data['nombre_negocio'] ?? $data['nombre_fantasia'] ?? '');
$ruta = preg_replace('/[^a-zA-Z0-9-]/', '', strtolower(trim($data['ruta'] ?? '')));
$plan = trim($data['plan'] ?? 'Basico');
$max_profesionales = (int)($data['max_profesionales'] ?? $data['profesionales'] ?? 1);

if (!$nombre_completo || !$email || !$password || !$nombre_fantasia || !$ruta) {
    echo json_encode(['success' => false, 'error' => 'Por favor completa todos los campos obligatorios.']);
    exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    echo json_encode(['success' => false, 'error' => 'El formato del correo electrónico no es válido.']);
    exit;
}

if (strlen($password) < 6) {
    echo json_encode(['success' => false, 'error' => 'La contraseña debe tener al menos 6 caracteres.']);
    exit;
}

try {
    $pdo->beginTransaction();

    // 1. Verificar que el email no exista previamente
    $stmtCheckEmail = $pdo->prepare("SELECT id FROM usuarios WHERE email = :email LIMIT 1");
    $stmtCheckEmail->execute(['email' => $email]);
    if ($stmtCheckEmail->fetch()) {
        throw new Exception("El email '$email' ya está registrado.");
    }

    // 2. Verificar que la ruta del negocio (URL) no esté en uso
    $stmtCheckRuta = $pdo->prepare("SELECT id FROM negocios WHERE ruta = :ruta LIMIT 1");
    $stmtCheckRuta->execute(['ruta' => $ruta]);
    if ($stmtCheckRuta->fetch()) {
        throw new Exception("El enlace '$ruta' ya está en uso por otro negocio. Por favor, elige otro.");
    }

    // 3. Crear el Usuario
    $stmtUser = $pdo->prepare("INSERT INTO usuarios (nombre_completo, email, password) VALUES (:nombre, :email, :password)");
    $stmtUser->execute(['nombre' => $nombre_completo, 'email' => $email, 'password' => password_hash($password, PASSWORD_DEFAULT)]);
    $id_usuario = $pdo->lastInsertId();

    // 4. Obtener días de prueba vigentes y Crear el Negocio
    $diasPrueba = 15;
    try {
        $stmtConf = $pdo->query("SELECT COALESCE(dias_prueba_defecto, 15) FROM configuracion_global WHERE id = 1 LIMIT 1");
        if ($stmtConf && $valC = $stmtConf->fetchColumn()) {
            $diasPrueba = max(1, (int)$valC);
        }
    } catch (Exception $exConf) {}

    $stmtNegocio = $pdo->prepare("INSERT INTO negocios (nombre_fantasia, ruta, plan, max_profesionales, estado_pago, dias_prueba) VALUES (:fantasia, :ruta, :plan, :max_profesionales, 'prueba', :dias_p)");
    $stmtNegocio->execute(['fantasia' => $nombre_fantasia, 'ruta' => $ruta, 'plan' => $plan, 'max_profesionales' => $max_profesionales, 'dias_p' => $diasPrueba]);
    $id_negocio = $pdo->lastInsertId();

    // 5. Vincular al Usuario como Administrador de ese Negocio
    $stmtVinculo = $pdo->prepare("INSERT INTO personal_negocio (id_negocio, id_usuario, rol_en_local) VALUES (:id_negocio, :id_usuario, 'admin')");
    $stmtVinculo->execute(['id_negocio' => $id_negocio, 'id_usuario' => $id_usuario]);

    // Si todo salió bien, guardamos los cambios definitivamente
    $pdo->commit();

    // Aviso por email al SuperAdmin si no es una cuenta demo
    $esCuentaDemo = ($ruta === 'demo' || strtolower($email) === 'demo@agendatina.site' || strpos((string)$ruta, 'demo-') === 0);
    if (!$esCuentaDemo) {
        try {
            date_default_timezone_set('America/Argentina/Buenos_Aires');
            $superAdminEmail = !empty($_ENV['SUPERADMIN_EMAIL']) ? trim((string)$_ENV['SUPERADMIN_EMAIL']) : 'valochoaolguin@gmail.com';
            $safeNombre = htmlspecialchars($nombre_completo, ENT_QUOTES, 'UTF-8');
            $safeEmail = htmlspecialchars($email, ENT_QUOTES, 'UTF-8');
            $safeBiz = htmlspecialchars($nombre_fantasia, ENT_QUOTES, 'UTF-8');
            $safeRuta = htmlspecialchars($ruta, ENT_QUOTES, 'UTF-8');
            $safePlan = htmlspecialchars($plan, ENT_QUOTES, 'UTF-8');
            $fechaRegistroFmt = date('d/m/Y H:i');

            $subjectAdmin = "Nueva cuenta creada en Agendatina: {$nombre_fantasia} ({$plan})";
            $bodyAdmin = "
                <div style='font-family:Arial,Helvetica,sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;'>
                    <div style='background:linear-gradient(90deg,#D11149,#FC8712);padding:20px 24px;color:#ffffff;'>
                        <p style='margin:0;font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:.9;'>Nuevo Registro en Agendatina</p>
                        <h2 style='margin:6px 0 0;font-size:20px;'>{$safeBiz}</h2>
                    </div>
                    <div style='padding:22px 24px;color:#1e293b;font-size:14px;line-height:1.5;'>
                        <p style='margin:0 0 12px;'>Se acaba de crear una nueva cuenta el <strong>{$fechaRegistroFmt} hs</strong>:</p>
                        <div style='background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;'>
                            <p style='margin:6px 0;'><strong>Titular:</strong> {$safeNombre}</p>
                            <p style='margin:6px 0;'><strong>Email:</strong> {$safeEmail}</p>
                            <p style='margin:6px 0;'><strong>Emprendimiento:</strong> {$safeBiz}</p>
                            <p style='margin:6px 0;'><strong>Enlace público:</strong> <a href='https://agendatina.site/{$safeRuta}' style='color:#D11149;font-weight:bold;'>agendatina.site/{$safeRuta}</a></p>
                            <p style='margin:6px 0;'><strong>Plan elegido:</strong> {$safePlan} ({$max_profesionales} prof.) · Prueba gratuita: {$diasPrueba} días</p>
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
                . "Plan: {$plan} ({$max_profesionales} prof.) - Prueba gratuita: {$diasPrueba} dias\n"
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
                } catch (\Throwable $mPhpEx) {
                    error_log("Error PHPMailer aviso SuperAdmin en crear_usuario ({$superAdminEmail}): " . $mPhpEx->getMessage());
                }
            }

            if (!$enviadoAdmin) {
                $headersAdmin = "MIME-Version: 1.0\r\n"
                    . "Content-type: text/html; charset=UTF-8\r\n"
                    . "From: Agendatina <no-reply@agendatina.site>\r\n"
                    . "Reply-To: {$email}\r\n"
                    . "X-Mailer: PHP/" . phpversion();
                $encodedSubject = '=?UTF-8?B?' . base64_encode($subjectAdmin) . '?=';
                if (!@mail($superAdminEmail, $encodedSubject, $bodyAdmin, $headersAdmin)) {
                    error_log("Error fallback mail() aviso SuperAdmin en crear_usuario ({$superAdminEmail})");
                }
            }
        } catch (\Throwable $mAdminEx) {
            error_log("Error aviso registro al SuperAdmin en crear_usuario: " . $mAdminEx->getMessage());
        }
    }

    echo json_encode(['success' => true, 'message' => 'Cuenta y negocio creados exitosamente.']);

} catch (Exception $e) {
    // Si ocurre cualquier error en los 5 pasos, deshacemos todo para no dejar datos huérfanos
    if ($pdo->inTransaction()) { $pdo->rollBack(); }
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>