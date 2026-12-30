<?php
/**
 * [anima] Layout das páginas de formulários. A CSP do Passbolt não permite script nem estilo embutido.
 *
 * @var \App\View\AppView $this
 * @var string $title
 */
use Cake\Core\Configure;

$version = Configure::read('passbolt.version');
?>
<!doctype html>
<html class="dark" lang="pt-BR">
<head>
    <?= $this->Html->charset() ?>
    <title><?= h(Configure::read('passbolt.meta.title')) ?> | <?= h($title) ?></title>
    <?= $this->element('Header/meta') ?>
    <link rel="stylesheet" href="/anima-forms/tokens.css?v=<?= h($version) ?>">
    <link rel="stylesheet" href="/anima-forms/forms.css?v=<?= h($version) ?>">
</head>
<body>
<header class="top"><img src="/img/logo/logo_white.svg" alt="Ânima Vault" height="28"></header>
<?= $this->fetch('content') ?>
<noscript><p class="notice">Ative o JavaScript para usar esta página.</p></noscript>
</body>
</html>
