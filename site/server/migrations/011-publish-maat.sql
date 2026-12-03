UPDATE projects
SET listed = 1, status = 'live', edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), edited_by = 'amrmscll'
WHERE slug = 'maat';
