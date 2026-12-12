import { Injectable, Logger } from '@nestjs/common';

/**
 * نقطة واحدة لكل الرسائل الصادرة. حاليًا تسجّل فقط؛ في المرحلة 5 تُرسل عبر
 * WhatsApp Cloud API (قوالب Utility + Flows) دون تغيير أي كود يستدعيها.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  async newRfqForSuppliers(rfqId: string, supplierIds: string[]): Promise<void> {
    this.logger.log(`new RFQ ${rfqId} -> ${supplierIds.length} supplier(s)`);
  }

  async noSuppliersAvailable(rfqId: string): Promise<void> {
    this.logger.warn(`RFQ ${rfqId} has no eligible suppliers (admin alert)`);
  }

  async newOfferForCustomer(rfqId: string): Promise<void> {
    this.logger.log(`new offer on RFQ ${rfqId}`);
  }

  async offerUnlocked(rfqId: string, supplierId: string): Promise<void> {
    this.logger.log(`offer unlocked on RFQ ${rfqId}, notify supplier ${supplierId}`);
  }

  async creditNearLimit(supplierId: string): Promise<void> {
    this.logger.warn(`supplier ${supplierId} is near the credit limit`);
  }
}
