<?php
declare(strict_types=1);

// [anima] Copiado para /etc/passbolt/plugins.php: o CakePHP inclui este arquivo ao iniciar (BaseApplication::bootstrap).
// Registra o plugin Forms sem alterar nenhum arquivo do Passbolt.

use Composer\Autoload\ClassLoader;

if (!class_exists('Anima\Forms\FormsPlugin')) {
    $loader = new ClassLoader();
    $loader->addPsr4('Anima\\Forms\\', ROOT . '/plugins/Anima/Forms/src');
    $loader->register();
}

return ['Anima/Forms'];
