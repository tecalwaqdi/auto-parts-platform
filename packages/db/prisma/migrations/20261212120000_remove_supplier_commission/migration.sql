
-- DropForeignKey
ALTER TABLE "Commission" DROP CONSTRAINT "Commission_offerId_fkey";

-- DropForeignKey
ALTER TABLE "Commission" DROP CONSTRAINT "Commission_supplierId_fkey";

-- AlterTable
ALTER TABLE "Supplier" DROP COLUMN "creditLimitAmount",
DROP COLUMN "creditLimitCount";

-- DropTable
DROP TABLE "Commission";

-- DropEnum
DROP TYPE "CommissionStatus";


-- إعدادات لم تعد مستخدمة بعد إلغاء العمولة وحد المديونية
DELETE FROM "Setting" WHERE "key" IN ('commission', 'creditLimit');
