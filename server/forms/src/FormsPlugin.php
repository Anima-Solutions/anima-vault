<?php
declare(strict_types=1);

namespace Anima\Forms;

use Cake\Core\BasePlugin;
use Cake\Routing\RouteBuilder;

/**
 * [anima] Formulários de acesso: a equipe monta, o cliente responde por um link e os itens entram na pasta dele.
 */
class FormsPlugin extends BasePlugin
{
    private const UUID = '[0-9a-fA-F-]{36}';

    /**
     * @inheritDoc
     */
    public function routes(RouteBuilder $routes): void
    {
        $routes->plugin('Anima/Forms', ['path' => '/forms'], function (RouteBuilder $routes): void {
            $routes->setExtensions(['json']);
            $team = ['controller' => 'Forms'];

            $routes->connect('/', $team + ['action' => 'page'])->setMethods(['GET']);
            $routes->connect('/', $team + ['action' => 'create'])->setMethods(['POST']);
            $routes->connect('/list', $team + ['action' => 'index'])->setMethods(['GET']);
            $routes->connect('/folders', $team + ['action' => 'folders'])->setMethods(['GET']);
            foreach (['view' => 'GET', 'update' => 'PUT'] as $action => $method) {
                $routes->connect('/{id}', $team + ['action' => $action])
                    ->setPatterns(['id' => self::UUID])->setPass(['id'])->setMethods([$method]);
            }
            foreach (['link', 'revoke', 'duplicate'] as $action) {
                $routes->connect("/{id}/$action", $team + ['action' => $action])
                    ->setPatterns(['id' => self::UUID])->setPass(['id'])->setMethods(['POST']);
            }

            $public = ['controller' => 'PublicForms'];
            $routes->connect('/r', $public + ['action' => 'page'])->setMethods(['GET']);
            $routes->connect('/public/open', $public + ['action' => 'open'])->setMethods(['POST']);
            $routes->connect('/public/submit', $public + ['action' => 'submit'])->setMethods(['POST']);
        });
    }
}
