<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
if ($_SERVER['REQUEST_METHOD']!=='GET') {http_response_code(405);echo json_encode(['error'=>'method']);exit;}
$path=getenv('ROINVER_MAIL_CONFIG') ?: dirname((string)$_SERVER['DOCUMENT_ROOT']).'/roinver-mail-config.php';
$config=is_file($path)?require($path):[];
$enabled=!empty($config['smtp_password']) && filter_var($config['smtp_username']??'',FILTER_VALIDATE_EMAIL) && !empty($config['allowed_origins']);
echo json_encode(['enabled'=>(bool)$enabled]);
