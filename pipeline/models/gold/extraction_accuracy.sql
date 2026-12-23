-- Gold: share of automatically extracted rows the user confirmed without changing them, by reader and month.
-- Rows the user deleted or edited count against accuracy; rows the user added do not count as extracted.
with extracted as (
    select report_id, reader, date_trunc('month', confirmed_at)::date as month,
           jsonb_array_length(coalesce(raw_json -> 'rows', '[]'::jsonb)) as extracted_rows
    from {{ ref('bronze_reports') }}
    where status = 'confirmed' and reader in ('pdf_text', 'groq_vision', 'nvidia_vision')
),
unchanged as (
    select report_id, count(*) filter (where not edited) as unchanged_rows
    from {{ ref('silver_results') }}
    group by report_id
)
select
    e.reader,
    e.month,
    count(*) as n_reports,
    sum(e.extracted_rows) as extracted_rows,
    sum(least(coalesce(u.unchanged_rows, 0), e.extracted_rows)) as unchanged_rows,
    round(sum(least(coalesce(u.unchanged_rows, 0), e.extracted_rows))::numeric
          / nullif(sum(e.extracted_rows), 0), 4) as accuracy
from extracted as e
left join unchanged as u using (report_id)
where e.extracted_rows > 0
group by e.reader, e.month
