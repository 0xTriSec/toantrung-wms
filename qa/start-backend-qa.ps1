$env:DATABASE_URL="postgresql://user:xyb-4kalCEQLhk7JAa1!@localhost:5432/toantrung_wms_qa_test"
$env:NODE_ENV="development"
$env:AI_PROVIDER="mock"
$env:AI_ENABLED="true"
$env:FRONTEND_URL="http://localhost:5173"
$env:JWT_SECRET="vsbguWa/Utu4oKP+4Ycy1WJPoagZDj6GFH96o6NEf2U="
$env:JWT_ISSUER="toantrung-wms-auth"
$env:JWT_AUDIENCE="toantrung-wms-fe"
$env:COOKIE_SECURE="false"
$env:TRUST_PROXY_HOPS="1"
$env:PASSWORD_MIN_LENGTH="10"
$env:LOGIN_MAX_ATTEMPTS="5"
$env:LOGIN_WINDOW_MINUTES="15"
$env:LOGIN_USER_MAX_ATTEMPTS="20"
$env:LOGIN_USER_WINDOW_MINUTES="15"
$env:STEP_UP_MAX_ATTEMPTS="5"
$env:INVENTORY_QUERY_POLICY='{"directions":{"OPENING":"IN","RECEIPT":"IN","IN":"IN","RETURN":"IN","ISSUE":"OUT","OUT":"OUT","REVERSE_IN":"OUT"},"stockTypes":{"NORMAL":"MATERIAL","TOOLS":"TOOL","RETURNS":"RECOVERED"},"timestampStorage":"UTC","postedLedgerOnly":true,"openingEntriesInLedger":true}'
# QA riêng: hạn mức AI cao để G9 chạy xanh 3 lượt liên tiếp không dọn tay (không đụng cấu hình sản phẩm).
$env:AI_DAILY_LIMIT_PER_USER="1000"
$env:AI_DAILY_TOKEN_BUDGET="5000000"
# Luôn chạy từ thư mục backend dù gọi script từ repo root (sửa lỗi Cannot find module './main.ts').
Set-Location (Join-Path $PSScriptRoot '..' 'backend')
npx ts-node -r tsconfig-paths/register src/main.ts
