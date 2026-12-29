<?php
declare(strict_types=1);

chdir('/app');
require '/app/tests/bootstrap.php';

$loader = new Composer\Autoload\ClassLoader();
$loader->addPsr4('Anima\\Forms\\Test\\', __DIR__);
$loader->addPsr4('Anima\\Forms\\', dirname(__DIR__) . '/src');
$loader->register();
