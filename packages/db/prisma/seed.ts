/**
 * البيانات الأولية: المدن، أشهر الماركات في السوق السعودي، تصنيفات القطع الثمانية،
 * أسماء القطع ومرادفاتها، الإعدادات الافتراضية، وحساب مدير النظام.
 * آمن للتشغيل أكثر من مرة (upsert).
 */
import 'dotenv/config';
import { DEFAULT_PLATFORM_SETTINGS } from '@app/shared';
import { createPrismaClient, hashPassword } from '../src/index.js';

const prisma = createPrismaClient(process.env.DATABASE_URL ?? '');

const CITIES = [
  { slug: 'riyadh', nameAr: 'الرياض', nameEn: 'Riyadh' },
  { slug: 'jeddah', nameAr: 'جدة', nameEn: 'Jeddah' },
  { slug: 'dammam', nameAr: 'الدمام', nameEn: 'Dammam' },
  { slug: 'makkah', nameAr: 'مكة المكرمة', nameEn: 'Makkah' },
  { slug: 'madinah', nameAr: 'المدينة المنورة', nameEn: 'Madinah' },
];

type ModelSeed = [slug: string, nameAr: string, nameEn: string, yearFrom: number];
const MAKES: { slug: string; nameAr: string; nameEn: string; models: ModelSeed[] }[] = [
  {
    slug: 'toyota',
    nameAr: 'تويوتا',
    nameEn: 'Toyota',
    models: [
      ['camry', 'كامري', 'Camry', 1990],
      ['corolla', 'كورولا', 'Corolla', 1990],
      ['hilux', 'هايلكس', 'Hilux', 1990],
      ['land-cruiser', 'لاندكروزر', 'Land Cruiser', 1990],
      ['yaris', 'يارس', 'Yaris', 2000],
      ['prado', 'برادو', 'Prado', 1996],
      ['fortuner', 'فورتشنر', 'Fortuner', 2005],
    ],
  },
  {
    slug: 'hyundai',
    nameAr: 'هيونداي',
    nameEn: 'Hyundai',
    models: [
      ['elantra', 'إلنترا', 'Elantra', 1995],
      ['accent', 'أكسنت', 'Accent', 1995],
      ['sonata', 'سوناتا', 'Sonata', 1995],
      ['tucson', 'توسان', 'Tucson', 2005],
      ['santa-fe', 'سانتافي', 'Santa Fe', 2001],
    ],
  },
  {
    slug: 'nissan',
    nameAr: 'نيسان',
    nameEn: 'Nissan',
    models: [
      ['patrol', 'باترول', 'Patrol', 1990],
      ['sunny', 'صني', 'Sunny', 1990],
      ['altima', 'التيما', 'Altima', 1998],
      ['navara', 'نافارا', 'Navara', 1998],
      ['x-trail', 'إكس تريل', 'X-Trail', 2001],
    ],
  },
  {
    slug: 'kia',
    nameAr: 'كيا',
    nameEn: 'Kia',
    models: [
      ['sportage', 'سبورتاج', 'Sportage', 1995],
      ['cerato', 'سيراتو', 'Cerato', 2004],
      ['k5', 'K5', 'K5', 2010],
      ['pegas', 'بيجاس', 'Pegas', 2017],
      ['sorento', 'سورينتو', 'Sorento', 2002],
    ],
  },
  {
    slug: 'chevrolet',
    nameAr: 'شفروليه',
    nameEn: 'Chevrolet',
    models: [
      ['tahoe', 'تاهو', 'Tahoe', 1995],
      ['silverado', 'سلفرادو', 'Silverado', 1999],
      ['malibu', 'ماليبو', 'Malibu', 1997],
      ['captiva', 'كابتيفا', 'Captiva', 2006],
    ],
  },
  {
    slug: 'ford',
    nameAr: 'فورد',
    nameEn: 'Ford',
    models: [
      ['explorer', 'إكسبلورر', 'Explorer', 1991],
      ['expedition', 'إكسبيديشن', 'Expedition', 1997],
      ['f-150', 'F-150', 'F-150', 1990],
      ['taurus', 'توروس', 'Taurus', 1990],
    ],
  },
  {
    slug: 'honda',
    nameAr: 'هوندا',
    nameEn: 'Honda',
    models: [
      ['accord', 'أكورد', 'Accord', 1990],
      ['civic', 'سيفيك', 'Civic', 1990],
      ['cr-v', 'CR-V', 'CR-V', 1996],
    ],
  },
  {
    slug: 'gmc',
    nameAr: 'جي إم سي',
    nameEn: 'GMC',
    models: [
      ['yukon', 'يوكن', 'Yukon', 1992],
      ['sierra', 'سييرا', 'Sierra', 1990],
    ],
  },
  {
    slug: 'mitsubishi',
    nameAr: 'ميتسوبيشي',
    nameEn: 'Mitsubishi',
    models: [
      ['pajero', 'باجيرو', 'Pajero', 1990],
      ['lancer', 'لانسر', 'Lancer', 1990],
      ['attrage', 'أتراج', 'Attrage', 2013],
    ],
  },
  {
    slug: 'lexus',
    nameAr: 'لكزس',
    nameEn: 'Lexus',
    models: [
      ['es', 'ES', 'ES', 1990],
      ['lx', 'LX', 'LX', 1996],
    ],
  },
];

/** تصنيفات القطع الثمانية (الشكل 11 في ملف المواصفات) مع أسماء ومرادفات أولية */
const CATEGORIES: {
  slug: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  parts: [nameAr: string, synonyms: string[]][];
}[] = [
  {
    slug: 'engine',
    nameAr: 'المحرك وملحقاته',
    nameEn: 'Engine',
    icon: 'engine',
    parts: [
      ['طرمبة ماء', ['مضخة ماء', 'واتر بمب']],
      ['سير مكينة', ['سير الدينمو', 'سير المروحة']],
      ['بواجي', ['شمعات الاحتراق', 'بلف']],
      ['كويلات', ['ملف إشعال', 'كويل']],
    ],
  },
  {
    slug: 'brakes',
    nameAr: 'الفرامل',
    nameEn: 'Brakes',
    icon: 'brakes',
    parts: [
      ['فحمات أمامي', ['تيل أمامي', 'بريك باد أمامي']],
      ['فحمات خلفي', ['تيل خلفي', 'بريك باد خلفي']],
      ['قرص فرامل', ['هوبات', 'ديسك']],
    ],
  },
  {
    slug: 'suspension',
    nameAr: 'نظام التعليق',
    nameEn: 'Suspension',
    icon: 'suspension',
    parts: [
      ['مساعدات أمامي', ['ممتص صدمات', 'شوك أب']],
      ['مقصات', ['مقص أمامي']],
      ['بلف عكس', ['كفرات المقص']],
    ],
  },
  {
    slug: 'electrical',
    nameAr: 'الكهرباء والبطارية',
    nameEn: 'Electrical',
    icon: 'battery',
    parts: [
      ['بطارية', ['ركم', 'بطارية سيارة']],
      ['دينمو', ['مولد كهرباء', 'الترنيتر']],
      ['سلف', ['مارش', 'ستارتر']],
    ],
  },
  {
    slug: 'cooling',
    nameAr: 'التبريد والرديتر',
    nameEn: 'Cooling',
    icon: 'radiator',
    parts: [
      ['رديتر', ['مبرد', 'راديتر']],
      ['مروحة رديتر', ['مروحة تبريد']],
      ['كمبروسر مكيف', ['ضاغط المكيف']],
    ],
  },
  {
    slug: 'transmission',
    nameAr: 'ناقل الحركة',
    nameEn: 'Transmission',
    icon: 'gears',
    parts: [
      ['قير', ['ناقل حركة', 'جير']],
      ['كلتش', ['دبرياج', 'طقم كلتش']],
      ['عكوس', ['عمود الدوران', 'درايف شافت']],
    ],
  },
  {
    slug: 'body',
    nameAr: 'الهيكل والصاج',
    nameEn: 'Body',
    icon: 'car',
    parts: [
      ['صدام أمامي', ['دعامية أمامية']],
      ['شمعة أمامية', ['اسطب أمامي', 'فانوس أمامي']],
      ['مرآة جانبية', ['مراية']],
    ],
  },
  {
    slug: 'filters-oils',
    nameAr: 'الفلاتر والزيوت',
    nameEn: 'Filters & Oils',
    icon: 'filter',
    parts: [
      ['فلتر زيت', ['فلتر مكينة']],
      ['فلتر هواء', ['فلتر مكينة هواء']],
      ['فلتر مكيف', ['فلتر كابينة']],
      ['زيت مكينة', ['زيت محرك']],
    ],
  },
];

async function main(): Promise<void> {
  for (const [i, c] of CITIES.entries()) {
    await prisma.city.upsert({
      where: { slug: c.slug },
      update: { nameAr: c.nameAr, nameEn: c.nameEn, sortOrder: i },
      create: { ...c, sortOrder: i },
    });
  }

  for (const [i, m] of MAKES.entries()) {
    const make = await prisma.make.upsert({
      where: { slug: m.slug },
      update: { nameAr: m.nameAr, nameEn: m.nameEn, sortOrder: i },
      create: { slug: m.slug, nameAr: m.nameAr, nameEn: m.nameEn, sortOrder: i },
    });
    for (const [slug, nameAr, nameEn, yearFrom] of m.models) {
      await prisma.carModel.upsert({
        where: { makeId_slug: { makeId: make.id, slug } },
        update: { nameAr, nameEn, yearFrom },
        create: { makeId: make.id, slug, nameAr, nameEn, yearFrom },
      });
    }
  }

  for (const [i, c] of CATEGORIES.entries()) {
    const category = await prisma.partCategory.upsert({
      where: { slug: c.slug },
      update: { nameAr: c.nameAr, nameEn: c.nameEn, icon: c.icon, sortOrder: i },
      create: { slug: c.slug, nameAr: c.nameAr, nameEn: c.nameEn, icon: c.icon, sortOrder: i },
    });
    for (const [nameAr, synonyms] of c.parts) {
      await prisma.partName.upsert({
        where: { categoryId_nameAr: { categoryId: category.id, nameAr } },
        update: { synonyms },
        create: { categoryId: category.id, nameAr, synonyms },
      });
    }
  }

  // الإعدادات: لا نستبدل قيمًا عدّلتها الإدارة
  for (const [key, value] of Object.entries(DEFAULT_PLATFORM_SETTINGS)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) throw new Error('SEED_ADMIN_PASSWORD must be >= 12 chars');
    await prisma.user.upsert({
      where: { email: adminEmail.toLowerCase() },
      update: {},
      create: {
        email: adminEmail.toLowerCase(),
        passwordHash: await hashPassword(adminPassword),
        role: 'SYSTEM_ADMIN',
        name: 'مدير النظام',
      },
    });
    console.info(`Admin user ready: ${adminEmail}`);
  } else {
    console.info('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: skipped admin user');
  }

  console.info('Seed complete');
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
