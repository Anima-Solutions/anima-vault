<?php
/**
 * [anima] Aviso a quem criou o formulário. Só nome do formulário e link da pasta: nenhuma resposta, nem criptografada.
 *
 * @var \App\View\AppView $this
 * @var array $body
 */
use App\Utility\Purifier;
use Cake\Routing\Router;

if (PHP_SAPI === 'cli') {
    Router::fullBaseUrl($body['fullBaseUrl']);
}

echo $this->element('Email/module/text', [
    'text' => 'O cliente respondeu ao formulário <strong>' . Purifier::clean($body['form_name']) . '</strong>. '
        . 'As respostas já estão na pasta, criptografadas para quem tem acesso a ela.',
]);
echo $this->element('Email/module/button', [
    'url' => Router::url("/app/folders/view/{$body['folder_id']}", true),
    'text' => 'Abrir a pasta',
]);
