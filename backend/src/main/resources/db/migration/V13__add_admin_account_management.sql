create table admin_activity (
    id bigserial primary key,
    actor_id bigint references app_users(id) on delete set null,
    target_id bigint references app_users(id) on delete set null,
    action text not null,
    subject text,
    created_at timestamptz not null default now()
);

create index ix_admin_activity_target on admin_activity(target_id, id desc);
alter table admin_activity enable row level security;

create table admin_hidden_size_charts (
    size_chart_id uuid primary key
);

alter table admin_hidden_size_charts enable row level security;

create view published_size_measurements with (security_invoker = true) as
select catalog.*
  from brand_size_measurements catalog
  join app_users seller on seller.id = catalog.seller_app_user_id
 where catalog.active = true
   and seller.status = 'active'
   and not exists (
       select 1 from admin_hidden_size_charts hidden where hidden.size_chart_id = catalog.size_chart_id
   );
