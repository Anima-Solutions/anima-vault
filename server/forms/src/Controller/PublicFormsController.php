<?php
declare(strict_types=1);

namespace Anima\Forms\Controller;

use Anima\Forms\Exception\FormUnavailableException;
use Anima\Forms\Exception\StaleRecipientsException;
use Anima\Forms\Service\SubmissionService;
use App\Controller\AppController;
use App\Service\Resources\ResourcesShareService;
use Cake\Event\EventInterface;

/**
 * Página do cliente. Sem sessão: só o token do link dá acesso, e nada aqui devolve dados guardados no Vault.
 */
class PublicFormsController extends AppController
{
    /**
     * @inheritDoc
     */
    public function beforeFilter(EventInterface $event)
    {
        $this->Authentication->allowUnauthenticated(['page', 'open', 'submit']);

        parent::beforeFilter($event);
    }

    /**
     * @return void
     */
    public function page(): void
    {
        $this->set('title', 'Formulário');
        $this->viewBuilder()->setLayout('Anima/Forms.forms');
    }

    /**
     * @param \App\Service\Resources\ResourcesShareService $share Compartilhamento do Passbolt
     * @return void
     */
    public function open(ResourcesShareService $share): void
    {
        $this->assertJson();
        try {
            $this->success(null, (new SubmissionService($share))->open($this->request->getData('token')));
        } catch (FormUnavailableException $e) {
            $this->error($e->getMessage(), ['reason' => $e->reason], 410);
        }
    }

    /**
     * @param \App\Service\Resources\ResourcesShareService $share Compartilhamento do Passbolt
     * @return void
     */
    public function submit(ResourcesShareService $share): void
    {
        $this->assertJson();
        try {
            (new SubmissionService($share))->submit((array)$this->request->getData());
            $this->success();
        } catch (FormUnavailableException $e) {
            $this->error($e->getMessage(), ['reason' => $e->reason], 410);
        } catch (StaleRecipientsException $e) {
            $this->error($e->getMessage(), $e->context, 409);
        }
    }
}
