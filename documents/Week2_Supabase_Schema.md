# Структура на базата в Supabase

GeoQuest Bulgaria · Проверено на 30.11.2026 г. чрез заявка за четене към системния каталог на PostgreSQL. Експортът съдържа имена и типове на колони, първични и външни ключове и състоянието на RLS.

## `auth.users`

RLS е включен. Показана е колоната, към която сочат връзките на приложението.

| Колона | Тип | Допуска NULL |
| --- | --- | --- |
| `id` | `uuid` | Не |

- `PRIMARY KEY (id)`

## `public.game_scores`

RLS е включен. Показани са всички колони в таблицата.

| Колона | Тип | Допуска NULL |
| --- | --- | --- |
| `user_id` | `uuid` | Не |
| `id` | `uuid` | Не |
| `mode` | `text` | Не |
| `total_points` | `integer` | Не |
| `duration_ms` | `bigint` | Не |
| `completed_at` | `timestamp with time zone` | Не |
| `scoring_version` | `text` | Да |
| `verification` | `text` | Не |
| `difficulty` | `text` | Да |
| `time_limit_seconds` | `integer` | Да |

- `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `PRIMARY KEY (user_id, id)`

## `public.location_catalog`

RLS е включен. Показани са всички колони в таблицата.

| Колона | Тип | Допуска NULL |
| --- | --- | --- |
| `panorama_id` | `text` | Не |
| `metadata` | `jsonb` | Не |
| `verification_status` | `text` | Не |
| `verified_at` | `timestamp with time zone` | Не |

- `PRIMARY KEY (panorama_id)`

## `public.profiles`

RLS е включен. Показани са всички колони в таблицата.

| Колона | Тип | Допуска NULL |
| --- | --- | --- |
| `id` | `uuid` | Не |
| `username` | `text` | Да |
| `avatar_url` | `text` | Да |

- `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `PRIMARY KEY (id)`

`auth.users` е управлявана от Supabase таблица. `public.profiles` и `public.game_scores` са свързани чрез нея. `public.location_catalog` е каталог за игрово съдържание с отделен първичен ключ. Резултатът пази обща оценка и няма външен ключ към конкретна панорама.
