-- Проверочные сети Bybit для реальной торговли владельцем — на ненастоящих деньгах.
-- Сеть — свойство ключа: test — тестовая сеть (api-testnet.bybit.com), demo — демо-торговля основного Bybit
-- (api-demo.bybit.com, цены основной сети). Ключ одной сети в другой не работает.
-- Существующие ключи остаются в основной сети.
alter table public.api_keys add column if not exists net text not null default 'main' check (net in ('main', 'test', 'demo'));
