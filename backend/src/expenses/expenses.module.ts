/** Expenses: what the school spends, pay terms and monthly salary runs. */
import { Module } from '@nestjs/common';
import { FleetModule } from '../fleet/fleet.module.js';
import { InstructorsModule } from '../instructors/instructors.module.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { Expenses } from './api.js';
import { ExpensesService } from './internal/expenses.service.js';
import { ExpensesController } from './internal/controllers.js';

@Module({
  imports: [FleetModule, InstructorsModule, SchedulingModule],
  providers: [ExpensesService, { provide: Expenses, useExisting: ExpensesService }],
  controllers: [ExpensesController],
  exports: [Expenses],
})
export class ExpensesModule {}
