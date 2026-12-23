-- Bronze: each report's raw_json exactly as the reader produced it. No names, no files.
select
    id as report_id,
    md5(profile_id::text) as person_key,
    reader,
    status,
    raw_json,
    created_at,
    confirmed_at
from {{ source('app', 'reports') }}
