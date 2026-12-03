# Протокол приёмочных испытаний

Дата прогона: 2026-12-03T16:56:43.313Z
Среда: http://localhost:3101

| № | Сценарий | Шаги | Ожидание | Результат |
|---|---|---|---|---|
| 1 | Создание документа | POST /api/documents (ожидали: 201, статус draft, номер СЭД-ГГГГ-NNNNNN; получили: 201 СЭД-2026-000012 draft) | 201, статус draft, номер СЭД-ГГГГ-NNNNNN | пройдено |
| 2 | Новая версия | POST /api/documents/:id/versions (ожидали: version = 2, currentVersion = 2, в ленте version.added; получили: version=2, currentVersion=2) | version = 2, currentVersion = 2, в ленте version.added | пройдено |
| 3 | Отправка на согласование | POST /api/documents/:id/submit (ожидали: on_approval, два согласования pending; получили: on_approval, согласований: 2, pending: 2) | on_approval, два согласования pending | пройдено |
| 4 | Одна согласование из двух | POST .../approvals/lawyer/decision approved (ожидали: статус on_approval, ждёт экономиста; получили: on_approval, waitingFor=economist) | статус on_approval, ждёт экономиста | пройдено |
| 5 | Оба согласования | POST .../approvals/economist/decision approved (ожидали: статус approved; получили: approved) | статус approved | пройдено |
| 6 | Подпись и запрет изменений | POST /sign дважды и POST /versions (ожидали: signed, затем 409 с {code, message}; получили: signed, 409 INVALID_TRANSITION, 409 INVALID_TRANSITION) | signed, затем 409 с {code, message} | пройдено |
| 7 | Отклонение и повторная отправка | reject с комментарием → submit (ожидали: rejected, затем on_approval с чистыми согласованиями; получили: rejected → on_approval, pending=2) | rejected, затем on_approval с чистыми согласованиями | пройдено |
| 8 | Идемпотентность создания | два POST с одним Idempotency-Key, затем POST с другим телом (ожидали: одинаковые id и regNumber, одна запись document.created, затем 409 IDEMPOTENCY_KEY_REUSED; получили: СЭД-2026-000015 / СЭД-2026-000015, document.created: 1, другое тело: 409 IDEMPOTENCY_KEY_REUSED) | одинаковые id и regNumber, одна запись document.created, затем 409 IDEMPOTENCY_KEY_REUSED | пройдено |

Итог: 8 из 8 сценариев пройдено.
