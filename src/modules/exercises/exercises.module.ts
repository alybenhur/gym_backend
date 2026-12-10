import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaModule } from '../media/media.module';
import { CatalogSeeder } from './catalog.seeder';
import { ExercisesController, MusclesController } from './exercises.controller';
import { ExercisesService } from './exercises.service';
import { Exercise, ExerciseSchema } from './schemas/exercise.schema';
import { Muscle, MuscleSchema } from './schemas/muscle.schema';

@Module({
  imports: [
    MediaModule,
    MongooseModule.forFeature([
      { name: Exercise.name, schema: ExerciseSchema },
      { name: Muscle.name, schema: MuscleSchema },
    ]),
  ],
  controllers: [ExercisesController, MusclesController],
  providers: [ExercisesService, CatalogSeeder],
  exports: [ExercisesService],
})
export class ExercisesModule {}
