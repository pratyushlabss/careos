-- Silver: one row per confirmed result, in the standard unit, with its LOINC code.
select
    r.id as result_id,
    r.report_id,
    md5(r.profile_id::text) as person_key,
    r.marker_code,
    m.marker_name,
    m.loinc,
    m.area,
    r.value,
    r.unit,
    m.standard_unit,
    r.ref_low,
    r.ref_high,
    r.status,
    r.edited,
    r.taken_on
from {{ source('app', 'results') }} as r
join {{ ref('markers') }} as m on m.marker_code = r.marker_code
where r.confirmed
