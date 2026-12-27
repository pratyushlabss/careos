-- MyCareOS: the API now runs as an Edge Function, whose copies share no memory. Uploads and questions per hour are
-- counted in audit_log, so the count needs an index.
create index if not exists audit_log_user_action_idx on audit_log(user_id, action, at);
