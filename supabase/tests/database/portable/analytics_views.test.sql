begin;
set local search_path to extensions, public;
select plan(3);

select ok(not has_schema_privilege('anon', 'analytics', 'USAGE'), 'anon cannot use the analytics schema');
select ok(not has_schema_privilege('authenticated', 'analytics', 'USAGE'), 'nor can signed-in users');
select ok(not has_table_privilege('authenticated', 'analytics.summary', 'SELECT'), 'or read the summary');

select * from finish();
rollback;
