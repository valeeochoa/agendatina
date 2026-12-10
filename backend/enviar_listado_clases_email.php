<?php
/**
 * Envío de listado consolidado de alumnos inscriptos a clases grupales por Email.
 *
 * Respeta la configuración individual de cada negocio en `configuracion_web`:
 *  - notificaciones_email = 1
 *  - email_listado_clases = 1
 *  - email_listado_clases_min (por defecto 30 minutos antes del inicio de la clase)
 *
 * NOTA PARA FUTURA ACTIVACIÓN CON CRON (mantener comentado por el momento según política del proyecto):
 *   (cada 5 min) /usr/bin/php /home/c2771918/public_html/backend/enviar_listado_clases_email.php
 */

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as PHPMailerException;
use PHPMailer\PHPMailer\SMTP;

if (!class_exists('PHPMailer\\PHPMailer\\PHPMailer')) {
    if (file_exists(__DIR__ . '/phpmailer/Exception.php')) @require_once __DIR__ . '/phpmailer/Exception.php';
    if (file_exists(__DIR__ . '/phpmailer/PHPMailer.php')) @require_once __DIR__ . '/phpmailer/PHPMailer.php';
    if (file_exists(__DIR__ . '/phpmailer/SMTP.php')) @require_once __DIR__ . '/phpmailer/SMTP.php';
}

header('Content-Type: application/json; charset=utf-8');
require_once __DIR__ . '/conexion.php';
date_default_timezone_set('America/Argentina/Buenos_Aires');

// Seguridad: solo ejecutable por CLI o por negocio autenticado en sesión (para prueba manual ?test_now=1)
$isCli = (PHP_SAPI === 'cli');
$sessionNegocioId = null;
if (!$isCli) {
    if (session_status() === PHP_SESSION_NONE) session_start();
    if (empty($_SESSION['id_negocio'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'No autorizado.']);
        exit;
    }
    $sessionNegocioId = (int)$_SESSION['id_negocio'];
}

// Auto-migración transparente de columnas y tabla de control anti-duplicados
try { $pdo->query("SELECT email_listado_clases FROM configuracion_web LIMIT 1"); }
catch (\Throwable $e) { try { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_listado_clases TINYINT(1) DEFAULT 1"); } catch (\Throwable $ex) {} }

try { $pdo->query("SELECT email_listado_clases_min FROM configuracion_web LIMIT 1"); }
catch (\Throwable $e) { try { $pdo->exec("ALTER TABLE configuracion_web ADD COLUMN email_listado_clases_min INT DEFAULT 30"); } catch (\Throwable $ex) {} }

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS envios_listado_clases_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        id_negocio INT NOT NULL,
        servicio VARCHAR(255) NOT NULL,
        fecha DATE NOT NULL,
        hora VARCHAR(10) NOT NULL,
        cantidad_inscriptos INT DEFAULT 0,
        enviado_en DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_clase_envio (id_negocio, servicio(120), fecha, hora)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch (\Throwable $e) {}

$today = date('Y-m-d');
$tomorrow = date('Y-m-d', strtotime('+1 day'));
$nowTs = time();

$sqlBiz = "
    SELECT n.id, n.nombre_fantasia,
           COALESCE(u.email, '') AS email_dueno,
           COALESCE(cw.notificaciones_email, 1) AS notificaciones_email,
           COALESCE(cw.email_listado_clases, 1) AS email_listado_clases,
           COALESCE(cw.email_listado_clases_min, 30) AS email_listado_clases_min
    FROM negocios n
    LEFT JOIN configuracion_web cw ON cw.id_negocio = n.id
    LEFT JOIN personal_negocio pn ON pn.id_negocio = n.id AND pn.rol_en_local = 'admin'
    LEFT JOIN usuarios u ON u.id = pn.id_usuario
    WHERE COALESCE(cw.notificaciones_email, 1) = 1
      AND COALESCE(cw.email_listado_clases, 1) = 1
";
$paramsBiz = [];
if ($sessionNegocioId !== null) {
    $sqlBiz .= " AND n.id = :id_neg";
    $paramsBiz['id_neg'] = $sessionNegocioId;
}
$sqlBiz .= " GROUP BY n.id";

$stmtBiz = $pdo->prepare($sqlBiz);
$stmtBiz->execute($paramsBiz);
$negocios = $stmtBiz->fetchAll(PDO::FETCH_ASSOC);

$enviados = 0;
$detalles = [];

foreach ($negocios as $neg) {
    $idNegocio = (int)$neg['id'];
    $emailDestino = trim((string)($neg['email_dueno'] ?? ''));
    if ($emailDestino === '' || !filter_var($emailDestino, FILTER_VALIDATE_EMAIL)) continue;

    $minAntes = max(5, min(240, (int)($neg['email_listado_clases_min'] ?? 30)));
    $businessName = trim((string)($neg['nombre_fantasia'] ?? 'Tu Negocio'));

    // Buscar reservas de clases grupales activas para hoy o mañana
    $stmtTurnos = $pdo->prepare("
        SELECT t.id, t.cliente_nombre, t.cliente_celular, t.fecha, t.hora, t.servicio, t.profesional, t.metodo_pago,
               s.cupo_maximo, s.capacidad, s.email_profesional, s.tipo_servicio
        FROM turnos t
        LEFT JOIN servicios s ON s.id_negocio = t.id_negocio AND LOWER(TRIM(s.nombre_servicio)) = LOWER(TRIM(t.servicio))
        WHERE t.id_negocio = :id_neg
          AND t.fecha IN (:hoy, :manana)
          AND t.estado IN ('confirmado', 'pendiente')
          AND (
              t.metodo_pago = 'Pase de Alumno'
              OR COALESCE(s.tipo_servicio, '') = 'alumnos'
              OR COALESCE(s.cupo_maximo, s.capacidad, 1) > 1
          )
        ORDER BY t.fecha ASC, t.hora ASC, t.id ASC
    ");
    $stmtTurnos->execute([
        'id_neg' => $idNegocio,
        'hoy' => $today,
        'manana' => $tomorrow
    ]);
    $rows = $stmtTurnos->fetchAll(PDO::FETCH_ASSOC);
    if (empty($rows)) continue;

    // Agrupar por clase (servicio + fecha + hora)
    $grupos = [];
    foreach ($rows as $r) {
        $horaShort = substr((string)$r['hora'], 0, 5);
        $key = $r['fecha'] . '|' . $horaShort . '|' . trim((string)$r['servicio']);
        if (!isset($grupos[$key])) {
            $grupos[$key] = [
                'fecha' => $r['fecha'],
                'hora' => $horaShort,
                'servicio' => trim((string)$r['servicio']),
                'profesional' => trim((string)($r['profesional'] ?? '')),
                'email_profesional' => trim((string)($r['email_profesional'] ?? '')),
                'cupo_maximo' => (int)($r['cupo_maximo'] ?: ($r['capacidad'] ?: 0)),
                'alumnos' => []
            ];
        }
        $grupos[$key]['alumnos'][] = $r;
    }

    foreach ($grupos as $g) {
        $classTs = strtotime($g['fecha'] . ' ' . $g['hora'] . ':00');
        if ($classTs === false) continue;

        $diffMinutes = ($classTs - $nowTs) / 60;
        // Enviar cuando falta entre 0 y $minAntes minutos para comenzar la clase
        if ($diffMinutes < 0 || $diffMinutes > $minAntes) continue;

        // Evitar duplicados si ya se envió este listado
        $stmtChk = $pdo->prepare("SELECT id FROM envios_listado_clases_log WHERE id_negocio = ? AND servicio = ? AND fecha = ? AND hora = ? LIMIT 1");
        $stmtChk->execute([$idNegocio, $g['servicio'], $g['fecha'], $g['hora']]);
        if ($stmtChk->fetchColumn()) continue;

        $totalInscriptos = count($g['alumnos']);
        $cupoLabel = $g['cupo_maximo'] > 0 ? "{$totalInscriptos}/{$g['cupo_maximo']} cupos" : "{$totalInscriptos} inscriptos";
        $fechaFmt = date('d/m/Y', $classTs);

        $rowsHtml = '';
        $idx = 1;
        foreach ($g['alumnos'] as $al) {
            $nom = htmlspecialchars((string)($al['cliente_nombre'] ?: 'Sin nombre'), ENT_QUOTES, 'UTF-8');
            $cel = htmlspecialchars((string)($al['cliente_celular'] ?: '-'), ENT_QUOTES, 'UTF-8');
            $rowsHtml .= "
                <tr>
                    <td style='padding:10px 12px;border-bottom:1px solid #f1f5f9;font-weight:700;color:#64748b;'>{$idx}</td>
                    <td style='padding:10px 12px;border-bottom:1px solid #f1f5f9;font-weight:700;color:#0f172a;'>{$nom}</td>
                    <td style='padding:10px 12px;border-bottom:1px solid #f1f5f9;color:#475569;'>{$cel}</td>
                </tr>
            ";
            $idx++;
        }

        $safeBiz = htmlspecialchars($businessName, ENT_QUOTES, 'UTF-8');
        $safeServ = htmlspecialchars($g['servicio'], ENT_QUOTES, 'UTF-8');
        $safeProf = htmlspecialchars($g['profesional'] ?: 'Sin asignar', ENT_QUOTES, 'UTF-8');
        $subject = "Listado de Clase: {$g['servicio']} ({$g['hora']} hs) - {$totalInscriptos} inscriptos | {$businessName}";
        $body = "
            <div style='font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;'>
                <div style='background:linear-gradient(90deg,#D11149,#FC8712);padding:20px 24px;color:#ffffff;'>
                    <p style='margin:0;font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:.9;'>Listado previo de clase · {$safeBiz}</p>
                    <h2 style='margin:6px 0 0;font-size:20px;'>{$safeServ}</h2>
                </div>
                <div style='padding:24px;'>
                    <p style='margin:0 0 14px;color:#334155;font-size:14px;'>
                        Tu clase comienza pronto (<strong>{$fechaFmt} a las {$g['hora']} hs</strong>). Aquí tenés el listado actualizado de alumnos inscriptos:
                    </p>
                    <div style='background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#334155;'>
                        <strong>Ocupación:</strong> {$cupoLabel} &nbsp;·&nbsp; <strong>Profesional:</strong> {$safeProf}
                    </div>
                    <table style='width:100%;border-collapse:collapse;font-size:13px;'>
                        <thead>
                            <tr style='background:#f8fafc;text-align:left;'>
                                <th style='padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;'>#</th>
                                <th style='padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Alumno/a</th>
                                <th style='padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Contacto</th>
                            </tr>
                        </thead>
                        <tbody>{$rowsHtml}</tbody>
                    </table>
                    <p style='margin:20px 0 0;font-size:12px;color:#94a3b8;'>
                        Podés configurar cuántos minutos antes recibir este correo desde <strong>Ajustes → Notificaciones por Email</strong> en Agendatina.
                    </p>
                </div>
            </div>
        ";

        $sentOk = false;
        if (class_exists('PHPMailer\\PHPMailer\\PHPMailer')) {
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
                $mail->Timeout    = 5;
                $mail->SMTPOptions = ['ssl' => ['verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true]];

                $mail->setFrom('no-reply@agendatina.site', 'Agendatina (Clases)');
                $mail->addAddress($emailDestino);
                if ($g['email_profesional'] !== '' && filter_var($g['email_profesional'], FILTER_VALIDATE_EMAIL) && strcasecmp($g['email_profesional'], $emailDestino) !== 0) {
                    $mail->addCC($g['email_profesional']);
                }
                $mail->isHTML(true);
                $mail->Subject = $subject;
                $mail->Body = $body;
                $mail->send();
                $sentOk = true;
            } catch (\Throwable $eMail) {
                error_log("Error enviando listado de clase ({$g['servicio']}): " . $eMail->getMessage());
            }
        }

        if ($sentOk) {
            try {
                $stmtLog = $pdo->prepare("INSERT IGNORE INTO envios_listado_clases_log (id_negocio, servicio, fecha, hora, cantidad_inscriptos) VALUES (?, ?, ?, ?, ?)");
                $stmtLog->execute([$idNegocio, $g['servicio'], $g['fecha'], $g['hora'], $totalInscriptos]);
            } catch (\Throwable $eLog) {}
            $enviados++;
            $detalles[] = [
                'negocio' => $businessName,
                'servicio' => $g['servicio'],
                'fecha' => $g['fecha'],
                'hora' => $g['hora'],
                'inscriptos' => $totalInscriptos
            ];
        }
    }
}

echo json_encode([
    'success' => true,
    'enviados' => $enviados,
    'detalles' => $detalles
]);
