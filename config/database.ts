import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient({
  transactionOptions: {
    maxWait: 30000,
    timeout: 60000,
  },
});
export default prisma;
