module.exports = [
"[project]/.next-internal/server/app/onboarding/page/actions.js { ACTIONS_MODULE0 => \"[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)\" } [app-rsc] (server actions loader, ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "4088d85189b4d42816ed4c3046dbc1bb5b48359130",
    ()=>__TURBOPACK__imported__module__$5b$project$5d2f$app$2f$onboarding$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createBusinessAction"]
]);
var __TURBOPACK__imported__module__$5b$project$5d2f2e$next$2d$internal$2f$server$2f$app$2f$onboarding$2f$page$2f$actions$2e$js__$7b$__ACTIONS_MODULE0__$3d3e$__$225b$project$5d2f$app$2f$onboarding$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$2922$__$7d$__$5b$app$2d$rsc$5d$__$28$server__actions__loader$2c$__ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i('[project]/.next-internal/server/app/onboarding/page/actions.js { ACTIONS_MODULE0 => "[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)" } [app-rsc] (server actions loader, ecmascript) <locals>');
var __TURBOPACK__imported__module__$5b$project$5d2f$app$2f$onboarding$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)");
}),
"[project]/.next-internal/server/app/onboarding/page/actions.js { ACTIONS_MODULE0 => \"[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)\" } [app-rsc] (server actions loader, ecmascript) <locals>", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([]);
var __TURBOPACK__imported__module__$5b$project$5d2f$app$2f$onboarding$2f$actions$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)");
;
}),
"[project]/app/onboarding/actions.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

/* __next_internal_action_entry_do_not_use__ [{"4088d85189b4d42816ed4c3046dbc1bb5b48359130":{"name":"createBusinessAction"}},"app/onboarding/actions.ts",""] */ __turbopack_context__.s([
    "createBusinessAction",
    ()=>createBusinessAction
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/build/webpack/loaders/next-flight-loader/server-reference.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/utils/supabase/server.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/lib/auth.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$action$2d$validate$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/build/webpack/loaders/next-flight-loader/action-validate.js [app-rsc] (ecmascript)");
;
;
;
async function createBusinessAction(formData) {
    const user = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["getAuthenticatedUser"])('/onboarding');
    // Enforce server-side verified email check
    if (!user.email_confirmed_at) {
        return {
            error: 'Email verification required. Please verify your email before creating a business.'
        };
    }
    const name = formData.get('name')?.trim() || '';
    let slug = formData.get('slug')?.trim().toLowerCase() || '';
    const currency = formData.get('currency') || 'INR';
    if (name.length < 2) {
        return {
            error: 'Business name must be at least 2 characters.'
        };
    }
    if (!slug) {
        slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
        return {
            error: 'Slug must contain only lowercase alphanumeric characters and hyphens.'
        };
    }
    if (currency !== 'INR' && currency !== 'USD') {
        return {
            error: 'Default currency must be INR or USD.'
        };
    }
    const supabase = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createClient"])();
    // Guard against duplicate businesses and duplicate Owner memberships
    const { data: existingOwnerMemberships } = await supabase.from('business_members').select('business_id').eq('user_id', user.id).eq('role', 'owner');
    if (existingOwnerMemberships && existingOwnerMemberships.length > 0) {
        return {
            success: true,
            alreadyExists: true,
            businessId: existingOwnerMemberships[0].business_id
        };
    }
    // Invoke the atomic create_business SECURITY DEFINER RPC
    const { data: businessId, error } = await supabase.rpc('create_business', {
        p_name: name,
        p_slug: slug,
        p_default_currency: currency
    });
    if (error) {
        if (error.message.includes('already owns a business') || error.message.includes('already has an active business membership')) {
            // Race condition / duplicate onboarding: User already owns a business
            const { data: existing } = await supabase.from('business_members').select('business_id').eq('user_id', user.id).eq('role', 'owner').limit(1);
            if (existing && existing.length > 0) {
                return {
                    success: true,
                    alreadyExists: true,
                    businessId: existing[0].business_id
                };
            }
        }
        if (error.message.includes('uq_business_slug')) {
            return {
                error: 'This organization slug is already in use. Please choose another slug.'
            };
        }
        return {
            error: error.message || 'Failed to create business workspace.'
        };
    }
    return {
        success: true,
        businessId
    };
}
;
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$action$2d$validate$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["ensureServerEntryExports"])([
    createBusinessAction
]);
(0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$webpack$2f$loaders$2f$next$2d$flight$2d$loader$2f$server$2d$reference$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerServerReference"])(createBusinessAction, "4088d85189b4d42816ed4c3046dbc1bb5b48359130", null);
}),
"[project]/lib/auth.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "getAuthenticatedUser",
    ()=>getAuthenticatedUser,
    "getUserBusinessContext",
    ()=>getUserBusinessContext,
    "requireBusinessRole",
    ()=>requireBusinessRole
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/utils/supabase/server.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$api$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next/dist/api/navigation.react-server.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/components/navigation.react-server.js [app-rsc] (ecmascript)");
;
;
async function getAuthenticatedUser(redirectPath = '/dashboard') {
    const supabase = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createClient"])();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])(`/login?redirect=${encodeURIComponent(redirectPath)}`);
    }
    if (!user.email_confirmed_at) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])(`/verify-email?email=${encodeURIComponent(user.email || '')}`);
    }
    return user;
}
async function getUserBusinessContext(requestedBusinessId) {
    const user = await getAuthenticatedUser();
    const supabase = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createClient"])();
    // Query all active memberships for this user
    const { data: memberships, error } = await supabase.from('business_members').select(`
      business_id,
      role,
      preferred_currency,
      businesses (
        id,
        name,
        slug,
        default_currency,
        is_archived
      )
    `).eq('user_id', user.id);
    if (error) {
        console.error('Failed to fetch memberships:', error);
        throw new Error(`Failed to load business memberships: ${error.message}`);
    }
    if (!memberships || memberships.length === 0) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])('/onboarding');
    }
    // Format list of all businesses the user belongs to (filter out null/inaccessible joined records)
    const allBusinesses = memberships.filter((m)=>m.businesses !== null).map((m)=>({
            business: m.businesses,
            role: m.role
        }));
    if (allBusinesses.length === 0) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])('/onboarding');
    }
    // Determine active business: requestedBusinessId if member, else first valid active business
    let activeMembership = memberships.find((m)=>m.business_id === requestedBusinessId && m.businesses !== null);
    if (!activeMembership) {
        activeMembership = memberships.find((m)=>m.businesses !== null);
    }
    if (!activeMembership) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])('/onboarding');
    }
    const business = activeMembership.businesses;
    const role = activeMembership.role;
    const preferred_currency = activeMembership.preferred_currency || business.default_currency || 'INR';
    return {
        user,
        business,
        role,
        preferred_currency,
        allBusinesses
    };
}
async function requireBusinessRole(businessId, allowedRoles) {
    const user = await getAuthenticatedUser();
    const supabase = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createClient"])();
    const { data: roleData, error } = await supabase.rpc('get_user_business_role', {
        target_business_id: businessId
    });
    if (error || !roleData) {
        throw new Error('Unauthorized: You are not a member of this business.');
    }
    const role = roleData;
    if (!allowedRoles.includes(role)) {
        throw new Error(`Unauthorized: Role '${role}' lacks permission for this operation.`);
    }
    return {
        user,
        role
    };
}
}),
"[project]/utils/supabase/server.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "createClient",
    ()=>createClient
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@supabase/ssr/dist/module/createServerClient.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-rsc] (ecmascript)");
;
;
async function createClient() {
    const cookieStore = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["cookies"])();
    return (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["createServerClient"])(("TURBOPACK compile-time value", "http://127.0.0.1:54321"), ("TURBOPACK compile-time value", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"), {
        cookies: {
            getAll () {
                return cookieStore.getAll();
            },
            setAll (cookiesToSet) {
                try {
                    cookiesToSet.forEach(({ name, value, options })=>cookieStore.set(name, value, options));
                } catch  {
                // Can be ignored if called from Server Component where response cookies cannot be set directly
                }
            }
        }
    });
}
}),
];

//# sourceMappingURL=_1ke3k7xppsar8._.js.map