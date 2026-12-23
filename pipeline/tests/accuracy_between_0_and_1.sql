select * from {{ ref('extraction_accuracy') }} where accuracy < 0 or accuracy > 1
