<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Service\RequestLimiter;
use PHPUnit\Framework\Attributes\TestDox;
use PHPUnit\Framework\TestCase;

class RequestLimiterTest extends TestCase
{
    #[TestDox('FORM-38 o limite vale para quaisquer segundos seguidos, também na virada do relógio, e por endereço')]
    public function testSlidingWindow(): void
    {
        $limiter = new RequestLimiter();
        $limiter->reset();
        $allowed = fn (string $ip = 'a') => $limiter->attempt($ip, 2, 2)['allowed'];
        while (time() % 2 === 0) {
            usleep(10000); // começa no fim de uma janela do relógio
        }

        $this->assertSame([true, true, false], [$allowed(), $allowed(), $allowed()]);
        usleep(1200000);
        $this->assertFalse($allowed(), 'a virada do relógio não zera a contagem');
        $this->assertTrue($allowed('b'));
        usleep(1000000);
        $this->assertTrue($allowed(), 'passada a janela, volta a aceitar');
        $limiter->reset();
    }
}
