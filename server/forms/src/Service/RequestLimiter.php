<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use Cake\Http\RateLimit\RateLimiterInterface;

/**
 * Conta as requisições dos últimos segundos, sob trava. Os contadores do CakePHP deixam passar o dobro na virada
 * da janela e mais do que o limite quando as requisições chegam juntas.
 */
class RequestLimiter implements RateLimiterInterface
{
    public const FILE = CACHE . 'anima_forms_requests.json';

    /**
     * @inheritDoc
     */
    public function attempt(string $identifier, int $limit, int $window, int $cost = 1): array
    {
        $file = fopen(self::FILE, 'c+');
        flock($file, LOCK_EX);
        $now = microtime(true);
        $requests = json_decode(stream_get_contents($file), true) ?: [];
        // Só ficam no arquivo os endereços que chamaram dentro da janela.
        $requests = array_filter(array_map(
            fn (array $times) => array_values(array_filter($times, fn (float|int $time) => $time > $now - $window)),
            $requests,
        ));
        $times = $requests[$identifier] ?? [];
        $allowed = count($times) + $cost <= $limit;
        if ($allowed) {
            $times = array_merge($times, array_fill(0, $cost, $now));
            $requests[$identifier] = $times;
        }
        ftruncate($file, 0);
        rewind($file);
        fwrite($file, json_encode($requests));
        fclose($file); // grava e solta a trava

        return [
            'allowed' => $allowed,
            'limit' => $limit,
            'remaining' => $limit - count($times),
            'reset' => (int)ceil(($times[0] ?? $now) + $window),
        ];
    }

    /**
     * Esquece todos os endereços: o arquivo é um só.
     *
     * @param string $identifier Não usado
     * @return void
     */
    public function reset(string $identifier = ''): void
    {
        file_put_contents(self::FILE, '', LOCK_EX);
    }
}
