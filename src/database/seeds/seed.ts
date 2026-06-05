import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { UsersService } from '../../modules/users/users.service';
import { UserRole } from '../../modules/users/entities/user.entity';
import { StoresService } from '../../modules/stores/stores.service';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const usersService = app.get(UsersService);
  const storesService = app.get(StoresService);

  try {
    console.log('Seeding database...');

    // Seed default categories
    await storesService.seedDefaults();
    console.log('Default categories seeded.');

    // Create a seller (store owner)
    const sellerEmail = 'seller@test.com';
    const plainPassword = 'Password123!';
    const hashedPassword = await bcrypt.hash(plainPassword, 10);
    
    let seller;
    try {
      seller = await usersService.create({
        email: sellerEmail,
        password: hashedPassword,
        firstName: 'Test',
        lastName: 'Seller',
      });
      console.log('Seller account created.');
    } catch (e) {
      seller = await usersService.findByEmail(sellerEmail);
      if (seller) {
        await usersService.update(seller.id, { password: hashedPassword } as any);
        console.log('Seller account password updated.');
      }
    }
    
    if (seller) {
      await usersService.update(seller.id, { role: UserRole.STORE_OWNER } as any);
      console.log('Seller account updated with STORE_OWNER role.');
    }

    // Create an operator
    const operatorEmail = 'operator@test.com';
    let operator;
    try {
      operator = await usersService.create({
        email: operatorEmail,
        password: hashedPassword,
        firstName: 'Test',
        lastName: 'Operator',
      });
      console.log('Operator account created.');
    } catch (e) {
      operator = await usersService.findByEmail(operatorEmail);
    }

    if (operator) {
      // Find the first available store to attach the operator
      const stores = await (storesService as any).storesRepository.find();
      if (stores.length > 0) {
        await usersService.update(operator.id, { 
          role: UserRole.OPERATOR,
          assignedStore: stores[0] 
        } as any);
        console.log(`Operator account assigned to store: ${stores[0].name}`);
      } else {
        await usersService.update(operator.id, { role: UserRole.OPERATOR } as any);
        console.log('Operator account updated with OPERATOR role (no store found).');
      }
    }

    console.log('Database seeded successfully!');
  } catch (error) {
    console.error('Error seeding database:', error);
  } finally {
    await app.close();
  }
}

bootstrap();
