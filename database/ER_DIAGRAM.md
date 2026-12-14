# GeoQuest Bulgaria database

`database/schema.sql` assembles the migrations for a new Supabase project. Apply only pending migrations to existing projects.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : owns
    AUTH_USERS ||--o{ GAME_SCORES : owns
    AUTH_USERS ||--o| CATALOG_ADMINS : grants
    AUTH_USERS ||--o| LEADERBOARD_HIDDEN : moderates
    AUTH_USERS {
        uuid id PK
        boolean is_anonymous
    }
    PROFILES {
        uuid id PK,FK
        text username
    }
    GAME_SCORES {
        uuid user_id PK,FK
        uuid id PK
        integer total_points
        text mode
        text difficulty
        timestamptz completed_at
    }
    CATALOG_ADMINS {
        uuid user_id PK,FK
    }
    LEADERBOARD_HIDDEN {
        uuid user_id PK,FK
    }
    GOOGLE_LOCATION_CATALOG {
        uuid id PK
        text name
        numeric longitude
        numeric latitude
        text environment
        text status
        bigint admin_revision
    }
    LOCATION_CATALOG {
        text panorama_id PK
        jsonb metadata
        text verification_status
        timestamptz verified_at
        bigint admin_revision
    }
```

`profiles` and `game_scores` have owner-only access policies. The public leaderboard derives each player's best eligible score without exposing emails or private score histories. Authorized administrators can hide or restore a player's public entries. Google catalog drafts are visible only to authorized administrators. Publication exposes the editorial seed after an administrator checks live coverage. The legacy catalog serves earlier clients. Both role grants and moderation flags live in the private database schema.
