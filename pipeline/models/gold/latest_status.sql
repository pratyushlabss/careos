-- Gold: each person's latest result for each test.
select person_key, marker_code, marker_name, area, value, unit, status, taken_on
from (
    select s.*, row_number() over (partition by person_key, marker_code order by taken_on desc, result_id desc) as rn
    from {{ ref('silver_results') }} as s
) as ranked
where rn = 1
