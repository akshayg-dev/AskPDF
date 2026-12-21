import User from './user.model.js';
import { AppError } from '../../common/errors/app-error.js';

const publicUser = (user) => ({ id: user._id.toString(), email: user.email, name: user.name, createdAt: user.createdAt });

export const getCurrentUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw AppError.unauthorized('User account no longer exists');
  return publicUser(user);
};

export const updateCurrentUser = async (userId, { name }) => {
  const user = await User.findByIdAndUpdate(userId, { $set: { name } }, { returnDocument: 'after', runValidators: true });
  if (!user) throw AppError.notFound('User not found');
  return publicUser(user);
};

export { publicUser };
