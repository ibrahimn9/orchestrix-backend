import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { Customer } from '../src/modules/customers/entities/customer.entity';
import { Order } from '../src/modules/orders/entities/order.entity';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity';

async function bootstrap() {
  const dataSource = new DataSource(dataSourceOptions);
  await dataSource.initialize();
  console.log('Database connected.');

  const queryRunner = dataSource.createQueryRunner();
  await queryRunner.connect();

  try {
    const customers = await queryRunner.manager.find(Customer);
    console.log(`Found ${customers.length} customers. Processing...`);

    let updatedCount = 0;

    for (const customer of customers) {
      const orders = await queryRunner.manager.find(Order, {
        where: { customerId: customer.id },
        relations: ['items'],
      });

      const totalOrders = orders.length;
      let totalSpent = 0;
      let totalReturns = 0;

      for (const order of orders) {
        if (order.statsRecorded) {
          totalSpent += Number(order.totalAmount);
          
          if (order.returnRecorded) {
            totalReturns += 1;
            // Subtract returned items amount
            let refundAmount = 0;
            for (const item of order.items) {
              if (item.returnedQuantity > 0) {
                const effectiveUnitPrice = Number(item.unitPrice) - Number(item.discountAmount);
                refundAmount += effectiveUnitPrice * item.returnedQuantity;
              }
            }
            totalSpent = Math.max(0, totalSpent - refundAmount);
          }
        }
      }

      // Check if we need to update
      if (
        customer.totalOrders !== totalOrders ||
        Number(customer.totalSpent) !== totalSpent ||
        customer.totalReturns !== totalReturns
      ) {
        console.log(
          `Updating customer ${customer.id} (${customer.name}): ` +
          `Orders: ${customer.totalOrders} -> ${totalOrders}, ` +
          `Spent: ${customer.totalSpent} -> ${totalSpent}, ` +
          `Returns: ${customer.totalReturns} -> ${totalReturns}`
        );

        customer.totalOrders = totalOrders;
        customer.totalSpent = totalSpent;
        customer.totalReturns = totalReturns;

        await queryRunner.manager.save(Customer, customer);
        updatedCount++;
      }
    }

    console.log(`Done! Updated ${updatedCount} customers.`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await queryRunner.release();
    await dataSource.destroy();
  }
}

bootstrap();
