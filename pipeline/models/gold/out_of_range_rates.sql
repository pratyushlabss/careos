-- Gold: how often each test is outside its usual range, by month.
select
    marker_code,
    marker_name,
    area,
    date_trunc('month', taken_on)::date as month,
    count(*) as n_results,
    round(avg(case when status = 'out_of_range' then 1.0 else 0.0 end), 4) as out_of_range_rate,
    round(avg(case when status = 'borderline' then 1.0 else 0.0 end), 4) as borderline_rate
from {{ ref('silver_results') }}
group by 1, 2, 3, 4
