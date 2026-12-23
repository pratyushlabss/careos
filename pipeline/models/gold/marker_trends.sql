-- Gold: change from first to latest result per person and test, using the catalog's smallest meaningful change.
with ordered as (
    select
        s.person_key, s.marker_code, s.marker_name, s.value, s.taken_on, m.min_change,
        first_value(s.value) over w as first_value,
        first_value(s.taken_on) over w as first_taken_on,
        last_value(s.value) over w as last_value,
        last_value(s.taken_on) over w as last_taken_on,
        count(*) over w as n_results
    from {{ ref('silver_results') }} as s
    join {{ ref('markers') }} as m using (marker_code)
    window w as (partition by s.person_key, s.marker_code order by s.taken_on, s.result_id
                 rows between unbounded preceding and unbounded following)
)
select distinct
    person_key,
    marker_code,
    marker_name,
    n_results,
    first_taken_on,
    last_taken_on,
    first_value,
    last_value,
    last_value - first_value as change,
    case
        when n_results < 2 then 'insufficient'
        when last_value - first_value >= min_change then 'rising'
        when first_value - last_value >= min_change then 'falling'
        else 'stable'
    end as direction
from ordered
