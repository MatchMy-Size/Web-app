create table seller_chart_categories (
    id uuid primary key,
    seller_app_user_id bigint not null references app_users(id) on delete cascade,
    department varchar(16) not null check (department in ('MEN', 'WOMEN', 'CHILDREN', 'UNISEX')),
    name varchar(80) not null check (btrim(name) <> ''),
    measurement_template varchar(16) not null,
    unique (seller_app_user_id, id)
);

create unique index ux_seller_chart_categories_name
    on seller_chart_categories (seller_app_user_id, department, lower(name));

alter table seller_chart_categories enable row level security;

alter table brand_size_measurements
    add column seller_chart_category_id uuid,
    add constraint fk_catalog_seller_chart_category
        foreign key (seller_app_user_id, seller_chart_category_id)
        references seller_chart_categories (seller_app_user_id, id);
