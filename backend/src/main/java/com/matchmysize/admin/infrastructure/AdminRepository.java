package com.matchmysize.admin.infrastructure;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.matchmysize.shared.config.JsonMaps;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AdminRepository {
    public record Account(
        long id, String role, String status, String name, String businessName,
        String email, String loginEmail, String phone, String address,
        OffsetDateTime createdAt
    ) {}

    public record Overview(long customers, long sellers, long suspended, long publishedCharts) {}
    public record Chart(UUID id, String name, String category, String department, long sizes, boolean hidden) {}
    public record CustomerFeedback(List<FitFeedback> fitFeedback, Review review) {}
    public record FitFeedback(
        UUID id, String product, String brand, String size, String category, String measurementProfileKey,
        String experience, String outcome, BigDecimal score, String confidence, String note, OffsetDateTime updatedAt
    ) {}
    public record Review(String name, int rating, String message, String status) {}
    public record Activity(String action, String subject, String actor, OffsetDateTime createdAt) {}

    private static final String MANAGED = "role in ('customer', 'seller')";
    private static final String DISPLAY_NAME = """
        coalesce(nullif(profile_data->>'contactName', ''), nullif(profile_data->>'displayName', ''),
                 nullif(trim(concat_ws(' ', profile_data->>'firstName', profile_data->>'lastName')), ''))
        """;
    private static final String ACCOUNT_FIELDS = """
        id, role, status, auth_email, phone_number, created_at,
        coalesce(nullif(profile_data->>'email', ''), email) as contact_email,
        coalesce(nullif(profile_data->>'businessName', ''), profile_data->>'brandName') as business_name,
        profile_data->>'address' as address,
        """ + DISPLAY_NAME + " as name";
    private static final String ACCOUNT_FILTER = """
         where role = :role
           and (:status = '' or status = :status)
           and (strpos(lower(concat_ws(' ', auth_email, email, phone_number, profile_data->>'email',
                 profile_data->>'phoneNumber', profile_data->>'businessName', profile_data->>'brandName',
                 profile_data->>'contactName', profile_data->>'displayName', profile_data->>'firstName',
                 profile_data->>'lastName')), lower(:search)) > 0 or :search = '')
        """;

    private final JdbcClient jdbc;
    private final JsonMaps jsonMaps;

    public AdminRepository(JdbcClient jdbc, JsonMaps jsonMaps) {
        this.jdbc = jdbc;
        this.jsonMaps = jsonMaps;
    }

    public Overview overview() {
        return jdbc.sql("""
                select count(*) filter (where role = 'customer') as customers,
                       count(*) filter (where role = 'seller') as sellers,
                       count(*) filter (where role in ('customer', 'seller') and status = 'suspended') as suspended,
                       (select count(distinct size_chart_id) from published_size_measurements) as published_charts
                  from app_users
                """)
            .query((rs, n) -> new Overview(rs.getLong("customers"), rs.getLong("sellers"),
                rs.getLong("suspended"), rs.getLong("published_charts")))
            .single();
    }

    public List<Account> accounts(String role, String status, String search, int offset, int pageSize) {
        return jdbc.sql("select " + ACCOUNT_FIELDS + " from app_users " + ACCOUNT_FILTER + """
                 order by created_at desc, id desc
                 limit :pageSize offset :offset
                """)
            .param("role", role).param("status", status).param("search", search)
            .param("pageSize", pageSize).param("offset", offset)
            .query(this::mapAccount).list();
    }

    public long accountCount(String role, String status, String search) {
        return jdbc.sql("select count(*) from app_users " + ACCOUNT_FILTER)
            .param("role", role).param("status", status).param("search", search)
            .query(Long.class).single();
    }

    public Optional<Account> account(long id, boolean forUpdate) {
        return jdbc.sql("select " + ACCOUNT_FIELDS + " from app_users where id = :id and " + MANAGED
                + (forUpdate ? " for update" : ""))
            .param("id", id).query(this::mapAccount).optional();
    }

    public void updateProfile(long id, String email, Map<String, Object> changes) {
        jdbc.sql("""
                update app_users
                   set email = :email,
                       profile_data = profile_data || cast(:changes as jsonb),
                       updated_at = now()
                 where id = :id and
                """ + MANAGED)
            .param("id", id).param("email", email).param("changes", jsonMaps.write(changes)).update();
    }

    public void updateStatus(long id, String status) {
        jdbc.sql("update app_users set status = :status, updated_at = now() where id = :id and " + MANAGED)
            .param("id", id).param("status", status).update();
    }

    public void renameCatalogBrand(long sellerId, String name) {
        jdbc.sql("""
                update brand_size_measurements
                   set brand_name = :name, business_name = :name,
                       raw_data = raw_data || jsonb_build_object('brandName', cast(:name as text), 'businessName', cast(:name as text)),
                       updated_at = now()
                 where seller_app_user_id = :id
                """)
            .param("id", sellerId).param("name", name).update();
    }

    public List<Chart> charts(long sellerId) {
        return jdbc.sql("""
                select catalog.size_chart_id,
                       coalesce(max(catalog.raw_data->>'productName'), max(catalog.raw_data->>'title'),
                                max(catalog.subcategory), max(catalog.clothing_type), 'Size chart') as name,
                       coalesce(max(catalog.clothing_type), '') as category,
                       coalesce(max(catalog.gender), max(catalog.category), '') as department,
                       count(*) as sizes,
                       hidden.size_chart_id is not null as hidden
                  from brand_size_measurements catalog
                  left join admin_hidden_size_charts hidden on hidden.size_chart_id = catalog.size_chart_id
                 where catalog.seller_app_user_id = :id and catalog.active
                 group by catalog.size_chart_id, hidden.size_chart_id
                 order by lower(coalesce(max(catalog.raw_data->>'productName'), max(catalog.clothing_type), '')),
                          catalog.size_chart_id
                """)
            .param("id", sellerId)
            .query((rs, n) -> new Chart(rs.getObject("size_chart_id", UUID.class), rs.getString("name"),
                rs.getString("category"), rs.getString("department"), rs.getLong("sizes"), rs.getBoolean("hidden")))
            .list();
    }

    public boolean updateChartVisibility(UUID chartId, boolean hidden) {
        var sql = hidden ? """
                insert into admin_hidden_size_charts(size_chart_id) values (:chartId) on conflict do nothing
                """ : "delete from admin_hidden_size_charts where size_chart_id = :chartId";
        return jdbc.sql(sql).param("chartId", chartId).update() > 0;
    }

    public CustomerFeedback customerFeedback(long id) {
        var feedback = jdbc.sql("""
                select id, product_title, brand_name, recommended_size, category, measurement_profile_key,
                       experience, outcome, recommendation_score, confidence, note, updated_at
                  from fit_feedback where app_user_id = :id
                 order by updated_at desc, id desc
                """)
            .param("id", id)
            .query((rs, n) -> new FitFeedback(rs.getObject("id", UUID.class), rs.getString("product_title"),
                rs.getString("brand_name"), rs.getString("recommended_size"), rs.getString("category"),
                rs.getString("measurement_profile_key"), rs.getString("experience"), rs.getString("outcome"),
                rs.getBigDecimal("recommendation_score"), rs.getString("confidence"), rs.getString("note"),
                rs.getObject("updated_at", OffsetDateTime.class)))
            .list();
        var review = jdbc.sql("""
                select display_name, rating, message, publication_status from site_feedback where app_user_id = :id
                """)
            .param("id", id)
            .query((rs, n) -> new Review(rs.getString("display_name"), rs.getInt("rating"),
                rs.getString("message"), rs.getString("publication_status")))
            .optional().orElse(null);
        return new CustomerFeedback(feedback, review);
    }

    public boolean updateReviewVisibility(long id, String status) {
        return jdbc.sql("""
                update site_feedback set publication_status = :status, updated_at = now()
                 where app_user_id = :id and publication_status <> :status
                """)
            .param("id", id).param("status", status).update() > 0;
    }

    public void recordActivity(long actor, long target, String action, String subject) {
        jdbc.sql("""
                insert into admin_activity(actor_id, target_id, action, subject) values (:actor, :target, :action, :subject)
                """)
            .param("actor", actor).param("target", target).param("action", action).param("subject", subject).update();
    }

    public List<Activity> activity(long target) {
        return jdbc.sql("""
                select activity.action, activity.subject, activity.created_at,
                       coalesce(nullif(actor.profile_data->>'displayName', ''), actor.auth_email, 'Administrator') as actor
                  from admin_activity activity
                  left join app_users actor on actor.id = activity.actor_id
                 where activity.target_id = :target
                 order by activity.id desc limit 20
                """)
            .param("target", target)
            .query((rs, n) -> new Activity(rs.getString("action"), rs.getString("subject"),
                rs.getString("actor"), rs.getObject("created_at", OffsetDateTime.class)))
            .list();
    }

    private Account mapAccount(ResultSet rs, int row) throws SQLException {
        var loginEmail = rs.getString("auth_email");
        // Customer phone authentication uses an internal synthetic email.
        if ("customer".equals(rs.getString("role"))) loginEmail = null;
        return new Account(rs.getLong("id"), rs.getString("role"), rs.getString("status"),
            rs.getString("name"), rs.getString("business_name"), rs.getString("contact_email"),
            loginEmail, rs.getString("phone_number"), rs.getString("address"),
            rs.getObject("created_at", OffsetDateTime.class));
    }
}
