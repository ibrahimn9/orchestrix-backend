import { CartItem, DeliveryInfo } from '../graph/state';
import { Store } from '../../stores/entities/store.entity';

export interface PriceBreakdown {
  subtotal: number;
  totalDiscount: number;
  deliveryFee: number;
  totalAmount: number;
}

/**
 * Calculates the total price of the order.
 */
export function calculateOrderTotal(
  cart: CartItem[],
  deliveryInfo: DeliveryInfo | null,
  store: Store
): PriceBreakdown {
  const subtotal = cart.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  const totalDiscount = cart.reduce((sum, item) => sum + (item.discountAmount * item.quantity), 0);

  let deliveryFee = 0;
  if (deliveryInfo && deliveryInfo.wilayaId) {
    const config = store.supportedWilayas?.find(w => Number(w.wilayaId) === Number(deliveryInfo.wilayaId));
    if (config) {
      deliveryFee = deliveryInfo.type === 'a_domicile' ? Number(config.homePriceDA) : Number(config.officePriceDA);
    }
  }

  const totalAmount = subtotal - totalDiscount + deliveryFee;

  return {
    subtotal,
    totalDiscount,
    deliveryFee,
    totalAmount
  };
}
