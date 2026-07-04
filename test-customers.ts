import prisma from './config/database';

async function test() {
  console.log('Checking customers in database...');
  
  const customers = await prisma.customer.findMany();
  console.log(`Total customers: ${customers.length}`);
  
  for (const cust of customers) {
    console.log(`Customer ${cust.id}: ${cust.customerName}, salesRepId: ${cust.salesRepId}, tin: ${cust.tinNumber}`);
  }
  
  const employees = await prisma.employee.findMany();
  console.log('\nEmployees:');
  for (const emp of employees) {
    console.log(`Employee ${emp.id}: ${emp.firstName} ${emp.lastName}`);
  }
  
  await prisma.$disconnect();
}

test().catch(err => {
  console.error(err);
  prisma.$disconnect();
  process.exit(1);
});
