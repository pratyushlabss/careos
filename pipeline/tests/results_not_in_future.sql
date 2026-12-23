-- Fails if any confirmed result is dated after today.
select result_id, taken_on
from {{ ref('silver_results') }}
where taken_on > current_date
