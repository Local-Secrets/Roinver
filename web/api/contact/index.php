<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function reply(int $status, array $body): never { http_response_code($status); echo json_encode($body); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405, ['error'=>'method']);
// Keep this configuration outside the public web directory.
$configPath = getenv('ROINVER_MAIL_CONFIG') ?: dirname((string)$_SERVER['DOCUMENT_ROOT']).'/roinver-mail-config.php';
if (!$configPath || !is_file($configPath)) reply(503, ['error'=>'unavailable']);
$config = require $configPath;
$token = (string)($config['gateway_token'] ?? '');
$auth = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
$gatewayAllowed = strlen($token)>=32 && hash_equals('Bearer '.$token, $auth);
$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$directAllowed = in_array($origin, $config['allowed_origins'] ?? [], true);
if (!$gatewayAllowed && !$directAllowed) reply(403, ['error'=>'origin']);
if (stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''),'application/json') !== 0) reply(415,['error'=>'type']);
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0)>22000) reply(413, ['error'=>'size']);
$raw = file_get_contents('php://input', false, null, 0, 22001);
if ($raw === false || strlen($raw)>22000) reply(413, ['error'=>'size']);
$data = json_decode($raw, true);
if (!is_array($data) || !empty($data['website'])) reply(400, ['error'=>'validation']);
function field(array $data, string $key, int $max): string { $v=$data[$key]??'';return is_string($v)&&strlen($v)<=$max?trim($v):''; }
$name=field($data,'name',480);$email=field($data,'email',254);$phone=field($data,'phone',40);$company=field($data,'company',640);$message=field($data,'message',15000);$lang=field($data,'lang',8);
$words=preg_split('/\s+/u',trim($message),-1,PREG_SPLIT_NO_EMPTY);
if (!$name || preg_match('/[\r\n]/',$name) || !filter_var($email,FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/',$email) || !preg_match('/^\+?[0-9() .-]{6,40}$/',$phone) || ($data['consent']??'')!=='on' || !in_array($lang,['es','en','fr','de','pt'],true) || !$words || count($words)>250) reply(400,['error'=>'validation']);
$user=(string)($config['smtp_username']??'');$pass=(string)($config['smtp_password']??'');
if (!filter_var($user,FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/',$user) || !$pass) reply(503,['error'=>'unavailable']);
// A short per-address rate limit; no enquiry content is stored on disk.
$rateKey=hash_hmac('sha256',(string)($_SERVER['REMOTE_ADDR']??'unknown'),$pass);
$rateFile=sys_get_temp_dir().'/roinver-contact-'.$rateKey;
$rateHandle=fopen($rateFile,'c+');
if (!$rateHandle || !flock($rateHandle,LOCK_EX)) reply(503,['error'=>'unavailable']);
$last=(int)stream_get_contents($rateHandle);
if (time()-$last<30) { flock($rateHandle,LOCK_UN);fclose($rateHandle);reply(429,['error'=>'rate']); }
ftruncate($rateHandle,0);rewind($rateHandle);fwrite($rateHandle,(string)time());flock($rateHandle,LOCK_UN);fclose($rateHandle);
function smtpRead($socket, array $expected): void {
 $all='';$code=0;
 do {
  $line=fgets($socket,2048);
  if ($line===false) throw new RuntimeException('SMTP connection closed');
  $all.=$line;if(strlen($all)>32768) throw new RuntimeException('SMTP response too long');
  if (!preg_match('/^(\d{3})([ -])/',$line,$m)) throw new RuntimeException('SMTP invalid response');
  $code=(int)$m[1];$continuing=$m[2]==='-';
 } while ($continuing);
 if (!in_array($code,$expected,true)) throw new RuntimeException('SMTP rejected command');
}
function smtpWrite($socket,string $value): void { $length=strlen($value);$offset=0;while($offset<$length){$n=fwrite($socket,substr($value,$offset));if($n===false||$n===0)throw new RuntimeException('SMTP write failed');$offset+=$n;} }
function smtpCommand($socket,string $value,array $expected): void { smtpWrite($socket,$value."\r\n");smtpRead($socket,$expected); }
$socket=null;
try {
 $context=stream_context_create(['ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'peer_name'=>'smtp.ionos.es','SNI_enabled'=>true]]);
 $socket=stream_socket_client('ssl://smtp.ionos.es:465',$errno,$errstr,12,STREAM_CLIENT_CONNECT,$context);
 if (!$socket) throw new RuntimeException('SMTP unavailable');
 stream_set_timeout($socket,12);
 smtpRead($socket,[220]);smtpCommand($socket,'EHLO roinver.com',[250]);smtpCommand($socket,'AUTH LOGIN',[334]);smtpCommand($socket,base64_encode($user),[334]);smtpCommand($socket,base64_encode($pass),[235]);
 smtpCommand($socket,'MAIL FROM:<'.$user.'>',[250]);smtpCommand($socket,'RCPT TO:<fvazquez@roinver.com>',[250,251]);smtpCommand($socket,'DATA',[354]);
 $body="Nombre: $name\nEmpresa: $company\nEmail: $email\nTeléfono: $phone\nIdioma: $lang\n\n$message";
 $mime='From: Roinver <'.$user.">\r\nTo: fvazquez@roinver.com\r\nReply-To: ".$email."\r\nSubject: Roinver - Nueva consulta web\r\nDate: ".gmdate('D, d M Y H:i:s').' +0000'."\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n".chunk_split(base64_encode($body),76,"\r\n");
 smtpWrite($socket,$mime.".\r\n");smtpRead($socket,[250]);
 // The mail server has accepted the message. A QUIT failure must not cause duplicate retries.
 @fwrite($socket,"QUIT\r\n");fclose($socket);reply(200,['ok'=>true]);
} catch (Throwable $e) {
 if (is_resource($socket)) fclose($socket);
 reply(502,['error'=>'delivery']);
}
