module.exports = [
"[externals]/crypto [external] (crypto, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("crypto", () => require("crypto"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/@opentelemetry/api [external] (next/dist/compiled/@opentelemetry/api, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/@opentelemetry/api", () => require("next/dist/compiled/@opentelemetry/api"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/next-server/app-page-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-page-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-page-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/compiled/next-server/app-route-turbo.runtime.dev.js [external] (next/dist/compiled/next-server/app-route-turbo.runtime.dev.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js", () => require("next/dist/compiled/next-server/app-route-turbo.runtime.dev.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/action-async-storage.external.js [external] (next/dist/server/app-render/action-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/action-async-storage.external.js", () => require("next/dist/server/app-render/action-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/after-task-async-storage.external.js [external] (next/dist/server/app-render/after-task-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/after-task-async-storage.external.js", () => require("next/dist/server/app-render/after-task-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-async-storage.external.js [external] (next/dist/server/app-render/work-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-async-storage.external.js", () => require("next/dist/server/app-render/work-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/app-render/work-unit-async-storage.external.js [external] (next/dist/server/app-render/work-unit-async-storage.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/app-render/work-unit-async-storage.external.js", () => require("next/dist/server/app-render/work-unit-async-storage.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/server/runtime-reacts.external.js [external] (next/dist/server/runtime-reacts.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/server/runtime-reacts.external.js", () => require("next/dist/server/runtime-reacts.external.js"));

module.exports = mod;
}),
"[externals]/next/dist/shared/lib/no-fallback-error.external.js [external] (next/dist/shared/lib/no-fallback-error.external.js, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("next/dist/shared/lib/no-fallback-error.external.js", () => require("next/dist/shared/lib/no-fallback-error.external.js"));

module.exports = mod;
}),
"[externals]/node:stream [external] (node:stream, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("node:stream", () => require("node:stream"));

module.exports = mod;
}),
"[externals]/path [external] (path, cjs)", ((__turbopack_context__, module, exports) => {

var mod = __turbopack_context__.x("path", () => require("path"));

module.exports = mod;
}),
"[project]/app/auth/callback/route.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "GET",
    ()=>GET
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/utils/supabase/server.ts [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/server.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$lib$2f$security$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/lib/security.ts [app-route] (ecmascript)");
;
;
;
;
async function GET(request) {
    const requestUrl = new URL(request.url);
    const code = requestUrl.searchParams.get('code');
    const rawNext = requestUrl.searchParams.get('next');
    let next = rawNext ? decodeURIComponent(rawNext) : null;
    if (next?.startsWith('/reset-password') || rawNext?.startsWith('/reset-password')) {
        next = '/reset-password';
    }
    // Enforces trusted canonical origin (uses configured NEXT_PUBLIC_SITE_URL or verified request origin)
    function getCanonicalOrigin(req) {
        // Local dev: stay on the exact host the browser used (localhost vs 127.0.0.1 have separate cookies)
        if ("TURBOPACK compile-time truthy", 1) {
            const hostHeader = req.headers.get('host') || '';
            if (/^(localhost|127\.0\.0\.1):\d+$/.test(hostHeader)) return `http://${hostHeader}`;
        }
        const trusted = (0, __TURBOPACK__imported__module__$5b$project$5d2f$lib$2f$security$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["getTrustedCanonicalOrigin"])(req);
        if (trusted) return trusted;
        if ("TURBOPACK compile-time falsy", 0) //TURBOPACK unreachable
        ;
        return 'http://127.0.0.1:3000';
    }
    const origin = getCanonicalOrigin(request);
    if (code) {
        const supabase = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$utils$2f$supabase$2f$server$2e$ts__$5b$app$2d$route$5d$__$28$ecmascript$29$__["createClient"])();
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) {
            // 1. Password Reset / Recovery Flow:
            // Preserve the active session so the user can call supabase.auth.updateUser({ password }) at /reset-password
            if (next === '/reset-password') {
                const resetUrl = new URL('/reset-password', origin);
                const response = __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["NextResponse"].redirect(resetUrl);
                // Explicitly attach exchanged session cookies to redirect response
                const cookieStore = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["cookies"])();
                cookieStore.getAll().forEach((cookie)=>{
                    response.cookies.set(cookie.name, cookie.value);
                });
                return response;
            }
            // 2. Email Confirmation Flow:
            // Signup → Email Confirmation → Login → Business Onboarding → Dashboard
            // Explicitly sign out the exchanged session so the user signs in with credentials at /login
            await supabase.auth.signOut();
            const verifyUrl = new URL('/verify-email?verified=true', origin);
            const response = __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["NextResponse"].redirect(verifyUrl);
            // Ensure any session cookies set during exchangeCodeForSession are deleted
            request.cookies.getAll().forEach((cookie)=>{
                if (cookie.name.includes('-auth-token') || cookie.name.startsWith('sb-')) {
                    response.cookies.delete(cookie.name);
                }
            });
            return response;
        }
    }
    // Handle errors gracefully based on flow
    if (next === '/reset-password') {
        const errorDescription = requestUrl.searchParams.get('error_description') || requestUrl.searchParams.get('error') || 'Invalid or expired password reset link';
        const resetUrl = new URL('/reset-password', origin);
        resetUrl.searchParams.set('error', errorDescription);
        return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["NextResponse"].redirect(resetUrl);
    }
    // Return the user to verify-email with error state
    return __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$server$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["NextResponse"].redirect(new URL('/verify-email?error=Invalid+or+expired+verification+link', origin));
}
}),
"[project]/lib/security.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "getTrustedCanonicalOrigin",
    ()=>getTrustedCanonicalOrigin,
    "isSafeInternalRedirect",
    ()=>isSafeInternalRedirect,
    "parseCSVLine",
    ()=>parseCSVLine,
    "parseCSVText",
    ()=>parseCSVText,
    "sanitizeCSVCell",
    ()=>sanitizeCSVCell,
    "validateCSVRowInput",
    ()=>validateCSVRowInput
]);
function isSafeInternalRedirect(path) {
    if (!path || typeof path !== 'string') {
        return false;
    }
    const trimmed = path.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
        return false;
    }
    if (trimmed.includes('://')) {
        return false;
    }
    if (/[\r\n\t\0]/.test(trimmed)) {
        return false;
    }
    return true;
}
function sanitizeCSVCell(val) {
    if (val === null || val === undefined) {
        return '""';
    }
    // Preserve pure numeric values
    if (typeof val === 'number') {
        return String(val);
    }
    let str = String(val);
    // Check if it is a pure numeric string (e.g. "42", "-15.5", "+300")
    const isPureNumber = !isNaN(Number(str)) && !isNaN(parseFloat(str)) && !/^[=+\-@\t\r]{2,}/.test(str);
    // Prepend single quote if it begins with formula trigger character and is not pure number
    if (!isPureNumber && /^[=+\-@\t\r]/.test(str)) {
        str = "'" + str;
    }
    // Quote and escape if contains comma, quote, or newline
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return `"${str}"`;
}
function parseCSVText(text) {
    if (!text || typeof text !== 'string') {
        return [];
    }
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;
    let i = 0;
    while(i < text.length){
        const char = text[i];
        if (char === '"') {
            if (inQuotes && i + 1 < text.length && text[i + 1] === '"') {
                currentField += '"';
                i += 2;
                continue;
            } else {
                inQuotes = !inQuotes;
                i++;
                continue;
            }
        }
        if (char === ',' && !inQuotes) {
            currentRow.push(currentField.trim());
            currentField = '';
            i++;
            continue;
        }
        if ((char === '\r' || char === '\n') && !inQuotes) {
            if (char === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
                i++;
            }
            currentRow.push(currentField.trim());
            if (currentRow.length > 1 || currentRow.length === 1 && currentRow[0] !== '') {
                rows.push(currentRow);
            }
            currentRow = [];
            currentField = '';
            i++;
            continue;
        }
        currentField += char;
        i++;
    }
    if (currentField !== '' || currentRow.length > 0) {
        currentRow.push(currentField.trim());
        if (currentRow.length > 1 || currentRow.length === 1 && currentRow[0] !== '') {
            rows.push(currentRow);
        }
    }
    return rows;
}
function parseCSVLine(line) {
    const fields = [];
    let field = '';
    let inQuotes = false;
    let i = 0;
    while(i < line.length){
        const char = line[i];
        if (char === '"') {
            if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
                field += '"';
                i += 2;
                continue;
            } else {
                inQuotes = !inQuotes;
                i++;
                continue;
            }
        }
        if (char === ',' && !inQuotes) {
            fields.push(field.trim());
            field = '';
            i++;
            continue;
        }
        field += char;
        i++;
    }
    fields.push(field.trim());
    return fields;
}
function validateCSVRowInput(row, rowNum = 1) {
    // 1. Strict Quantity validation: Reject non-integer / fractional / non-positive quantities
    const rawQty = row.quantity;
    let qty;
    if (typeof rawQty === 'number') {
        if (!Number.isInteger(rawQty) || rawQty <= 0) {
            return {
                valid: false,
                error: `Row ${rowNum}: Invalid quantity '${rawQty}'. Must be a positive whole integer.`
            };
        }
        qty = rawQty;
    } else {
        const strQty = String(rawQty ?? '').trim();
        if (!/^\d+$/.test(strQty) || parseInt(strQty, 10) <= 0) {
            return {
                valid: false,
                error: `Row ${rowNum}: Invalid quantity '${rawQty}'. Must be a positive whole integer.`
            };
        }
        qty = parseInt(strQty, 10);
    }
    // 2. Strict Date validation: Reject invalid dates rather than silently substituting today
    let dateStr = String(row.saleDate || '').trim();
    if (dateStr) {
        const parsedDate = new Date(dateStr);
        if (isNaN(parsedDate.getTime())) {
            return {
                valid: false,
                error: `Row ${rowNum}: Invalid sale date '${row.saleDate}'. Must be a valid date.`
            };
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            const [y, m, d] = dateStr.split('-').map(Number);
            if (m < 1 || m > 12 || d < 1 || d > 31) {
                return {
                    valid: false,
                    error: `Row ${rowNum}: Invalid calendar date '${row.saleDate}'.`
                };
            }
            dateStr = parsedDate.toISOString().split('T')[0];
        } else {
            dateStr = parsedDate.toISOString().split('T')[0];
        }
    } else {
        dateStr = new Date().toISOString().split('T')[0];
    }
    // 3. Strict Price validation: Reject invalid or negative prices explicitly provided
    let unitPrice;
    const rawPrice = row.unitPriceINR;
    if (rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== '') {
        const numPrice = typeof rawPrice === 'number' ? rawPrice : parseFloat(String(rawPrice).trim());
        if (isNaN(numPrice) || numPrice < 0) {
            return {
                valid: false,
                error: `Row ${rowNum}: Invalid unit price '${rawPrice}'. Must be a non-negative number.`
            };
        }
        unitPrice = numPrice;
    }
    return {
        valid: true,
        quantity: qty,
        saleDate: dateStr,
        unitPriceINR: unitPrice
    };
}
function getTrustedCanonicalOrigin(request) {
    // 1. Authoritative canonical origin from environment variable
    const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || process.env.SITE_URL;
    if (configuredOrigin) {
        try {
            const parsed = new URL(configuredOrigin);
            return parsed.origin;
        } catch  {
        // Invalid URL in env, fallback to safe checks
        }
    }
    // 2. Strict local development check against server hostname
    const hostname = request.nextUrl.hostname;
    const port = request.nextUrl.port ? `:${request.nextUrl.port}` : '';
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        return `http://127.0.0.1${port || ':3000'}`;
    }
    // 3. Fallback to server's own verified request URL (never x-forwarded-host)
    const protocol = request.nextUrl.protocol || 'https:';
    return `${protocol}//${hostname}${port}`;
}
}),
"[project]/utils/supabase/server.ts [app-route] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "createClient",
    ()=>createClient
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@supabase/ssr/dist/module/createServerClient.js [app-route] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-route] (ecmascript)");
;
;
async function createClient() {
    const cookieStore = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["cookies"])();
    return (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$supabase$2f$ssr$2f$dist$2f$module$2f$createServerClient$2e$js__$5b$app$2d$route$5d$__$28$ecmascript$29$__["createServerClient"])(("TURBOPACK compile-time value", "http://127.0.0.1:54321"), ("TURBOPACK compile-time value", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"), {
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

//# sourceMappingURL=%5Broot-of-the-server%5D__1danlw7iupuia._.js.map