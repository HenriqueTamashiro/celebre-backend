-- Horários de 5 em 5 minutos: arredonda os que já existem para o múltiplo de 5 mais próximo
-- (12:07 → 12:05, 19:03 → 19:05), no máximo 23:55.
UPDATE "celebration_template"
SET "time" = to_char(make_interval(secs => LEAST(round(extract(epoch FROM "time"::time) / 300) * 300, 86100)), 'HH24:MI')
WHERE extract(minute FROM "time"::time)::int % 5 <> 0;

UPDATE "notice"
SET "time" = to_char(make_interval(secs => LEAST(round(extract(epoch FROM "time"::time) / 300) * 300, 86100)), 'HH24:MI')
WHERE extract(minute FROM "time"::time)::int % 5 <> 0;
