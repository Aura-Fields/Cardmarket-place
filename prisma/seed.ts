import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Populando banco local com imagens do Unsplash...')

  await prisma.predictionBet.deleteMany()
  await prisma.predictionPool.deleteMany()
  await prisma.purchaseLog.deleteMany()
  await prisma.card.deleteMany()

  await prisma.card.createMany({
    data: [
      {
        title: 'Cyber Sol Oracle #01',
        description: 'Primeira edição limitada do oráculo soberano.',
        imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&q=80',
        orientation: 'PORTRAIT',
        size: 'STANDARD',
        isActive: true,
        isSold: false,
        soldPriceUsd: 500,
        ownerAddress: 'SuaCarteiraSolanaAqui',
      },
      {
        title: 'Solana Genesis Token',
        description: 'Card comemorativo de transações na rede Solana.',
        imageUrl: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
        orientation: 'LANDSCAPE',
        size: 'LARGE',
        isActive: true,
        isSold: false,
        soldPriceUsd: 250,
        ownerAddress: 'SuaCarteiraSolanaAqui',
      },
      {
        title: 'Aura Sovereign Node #03 (Vendido)',
        description: 'Card histórico já negociado na plataforma.',
        imageUrl: 'https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?w=600&q=80',
        orientation: 'PORTRAIT',
        size: 'STANDARD',
        isActive: true,
        isSold: true,
        soldPriceUsd: 750.0,
        ownerAddress: 'CompradorAnônimo',
      },
    ],
  })

  console.log('✅ Banco populado com sucesso!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })