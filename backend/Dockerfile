FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build
RUN npm prune --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Prisma migrate deploy cần openssl và Prisma CLI (prisma nằm ở devDeps nên bị prune mất).
# Seed production (prisma/seed.ts) chạy bằng ts-node nên cần thêm ts-node + typescript
# ở runtime (chỉ dùng cho `npm run prisma:seed` lúc deploy, không ảnh hưởng API).
RUN apk add --no-cache openssl && npm i -g prisma@5.20.0 ts-node@10.9.2 typescript@5
# 2.8: Chạy bằng user không phải root, giảm ảnh hưởng nếu bị RCE.
RUN chown -R node:node /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
# tsconfig.json bat buoc cho `npm run prisma:seed` (ts-node): khong co no, ts-node khong
# tim thay cau hinh TypeScript nen Node 20 xu ly file .ts nhu ESM va bao loi
# "Unknown file extension .ts" -> seed that bai, deploy bi block o buoc 7/8.
COPY --from=build --chown=node:node /app/tsconfig.json ./tsconfig.json
COPY --from=build --chown=node:node /app/prisma ./prisma
USER node
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
