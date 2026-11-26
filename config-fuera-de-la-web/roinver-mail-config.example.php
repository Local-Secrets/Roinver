<?php
// Store the filled file outside the web root. Never commit credentials.
return [
 'gateway_token' => '', // A secret of at least 32 characters, shared with CONTACT_GATEWAY_TOKEN.
 'smtp_username' => 'fvazquez@roinver.com',
 'smtp_password' => '',
 'allowed_origins' => ['https://www.roinver.com','https://roinver.com'],
];
